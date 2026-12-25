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
  ExpenseItem,
  TenantSummary,
  GlobalDocumentTemplatesConfig,
  TenantDocumentTemplatesOverride,
  DocumentTemplateKind,
  PlatformSeoConfig,
  PublicBookingProof,
} from '../types/mua';
import {
  INITIAL_PROFILE,
  INITIAL_SETTINGS,
  INITIAL_HOMEPAGE_CONFIG,
} from '../data/initialData';
import {
  normalizeBookingsWithDocumentCodes,
  generateNextDocumentCode,
  resolveClientCode,
  isShortClientCode,
  normalizeTenantCode,
  setActiveDocumentTenantCode,
  setActiveDocumentTimezone,
} from './documentCodes';
import { resolveTenantTimezone } from './timezone';
import { mergeMessageTemplates } from './messageTemplates';
import {
  DEFAULT_GLOBAL_DOCUMENT_TEMPLATES,
  resolveEffectiveDocumentTemplate,
  sanitizeGlobalDocumentTemplatesConfig,
  sanitizeTenantDocumentTemplatesOverride,
} from './documentTemplates';
import {
  DEFAULT_CHANGELOG_ENTRIES,
  compareChangelogVersionsDesc,
  normalizeChangelogVersion,
  sanitizeChangelogEntries,
} from '../data/changelogData';
import { buildAuthHeaders, buildTenantHeaders, getAuthToken, getAuthUser } from './authSession';

function notifyStoreUpdated(key: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('aura_storage_updated', { detail: { key } }));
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
      : {
          ...mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.portfolio, saved.portfolio),
          sliderBeforeImage:
            typeof saved.portfolio.sliderBeforeImage === 'string'
              ? saved.portfolio.sliderBeforeImage
              : '',
          sliderAfterImage:
            typeof saved.portfolio.sliderAfterImage === 'string'
              ? saved.portfolio.sliderAfterImage
              : '',
        };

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
      : {
          ...mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.blog, saved.blog),
          posts: Array.isArray(saved.blog.posts) ? saved.blog.posts : [],
        };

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
    showClientAuth: saved.showClientAuth === true,
    liveSalesNotification:
      saved.liveSalesNotification && typeof saved.liveSalesNotification === 'object'
        ? {
            enabled: saved.liveSalesNotification.enabled !== false,
            sourceFilter:
              saved.liveSalesNotification.sourceFilter === 'all_active'
                ? 'all_active'
                : 'confirmed_only',
            nameFormat:
              saved.liveSalesNotification.nameFormat === 'first_last_initial'
                ? 'first_last_initial'
                : 'first_name',
          }
        : INITIAL_HOMEPAGE_CONFIG.liveSalesNotification,
    seo:
      saved.seo && typeof saved.seo === 'object'
        ? {
            title: typeof saved.seo.title === 'string' ? saved.seo.title : '',
            description: typeof saved.seo.description === 'string' ? saved.seo.description : '',
            keywords: typeof saved.seo.keywords === 'string' ? saved.seo.keywords : '',
            ogImage: typeof saved.seo.ogImage === 'string' ? saved.seo.ogImage : '',
            faviconUrl: typeof saved.seo.faviconUrl === 'string' ? saved.seo.faviconUrl : '',
          }
        : undefined,
  };
}

function sanitizeSettings(raw: unknown): IntegrationSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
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
    hasTenantFonnteToken: Boolean(obj.hasTenantFonnteToken),
    tenantFonnteTokenMasked:
      typeof obj.tenantFonnteTokenMasked === 'string' ? obj.tenantFonnteTokenMasked : '',
    hasProviderFonnteToken: Boolean(obj.hasProviderFonnteToken),
    fonnteTokenSource:
      obj.fonnteTokenSource === 'tenant' || obj.fonnteTokenSource === 'provider'
        ? obj.fonnteTokenSource
        : 'none',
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
    changelogs: sanitizeChangelogEntries(obj.changelogs),
    documentTemplatesOverride: sanitizeTenantDocumentTemplatesOverride(
      obj.documentTemplatesOverride
    ),
  };
}

// Strict runtime-only state (100% hydrated from server Supabase database, zero browser storage)
let currentPackages: ServicePackage[] = [];
let currentPortfolio: PortfolioItem[] = [];
let currentReviews: ClientReview[] = [];
let currentBookings: Booking[] = [];
let currentSchedule: ScheduleBlock[] = [];
let currentProfile: MUAProfile = INITIAL_PROFILE;
let currentSettings: IntegrationSettings = sanitizeSettings(INITIAL_SETTINGS);
let currentHomepageConfig: HomepageConfig = INITIAL_HOMEPAGE_CONFIG;
let currentGlobalDocumentTemplates: GlobalDocumentTemplatesConfig =
  DEFAULT_GLOBAL_DOCUMENT_TEMPLATES;
let currentPlatformSeo: PlatformSeoConfig = { defaultOgImage: '', defaultTitleSuffix: '' };
let currentPublicTenantTemplateOverride: TenantDocumentTemplatesOverride | null = null;
let currentCashAccounts: CashBankAccount[] = [];
let currentPaymentTransactions: PaymentTransaction[] = [];
let currentPromotions: Promotion[] = [];
let currentServiceCategories: ServiceCategoryItem[] = [];
let currentEventTypes: EventTypeItem[] = [];
let currentAddons: PackageAddon[] = [];
let currentCart: CartItem[] = [];
let currentRecentOrders: RecentOrderSummary[] = [];
let currentExpenses: ExpenseItem[] = [];
let currentAppVersion: string =
  DEFAULT_CHANGELOG_ENTRIES[0]?.version || 'V1.0.14';
let currentTenant: TenantSummary = {
  id: 'default',
  tenantCode: '01',
  slug: 'default',
  name: INITIAL_PROFILE.atelierName || 'Aura Atelier Makeup',
  status: 'active',
  plan: 'enterprise',
  primaryDomain: '',
};
let currentTenantSuspended = false;

let currentIsHydrated = false;
let currentDatabaseConnected: boolean | null = null;
let currentDbSyncError: string | null = null;
let syncQueue: Promise<boolean> = Promise.resolve(true);

async function syncToServerDirect(patch: Record<string, unknown>): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const task = syncQueue.then(async () => {
    try {
      const token = getAuthToken();
      const res = await fetch('/api/store/sync', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, token),
        body: JSON.stringify(patch),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        currentDbSyncError = String(
          json?.error || 'Gagal menyimpan perubahan. Silakan coba lagi.'
        );
        if (res.status === 503) {
          currentDatabaseConnected = false;
        }
        notifyStoreUpdated('db_sync_status');
        await store.hydrateFromServer(undefined, true);
        return false;
      }
      currentDatabaseConnected = true;
      currentDbSyncError = null;
      let txStateChanged = false;
      if (Array.isArray(json?.deletedExpenseTxIds) && json.deletedExpenseTxIds.length > 0) {
        const delSet = new Set(json.deletedExpenseTxIds.map((id: unknown) => String(id || '')));
        const nextTxs = currentPaymentTransactions.filter((t) => !delSet.has(t.id));
        if (nextTxs.length !== currentPaymentTransactions.length) {
          currentPaymentTransactions = nextTxs;
          txStateChanged = true;
        }
      }
      if (Array.isArray(json?.syncedExpenseTxs) && json.syncedExpenseTxs.length > 0) {
        const nextTxs = [...currentPaymentTransactions];
        for (const rawTx of json.syncedExpenseTxs) {
          if (!rawTx || typeof rawTx !== 'object') continue;
          const syncedTx = rawTx as PaymentTransaction;
          const idx = nextTxs.findIndex((t) => t.id === syncedTx.id);
          if (idx >= 0) nextTxs[idx] = syncedTx;
          else nextTxs.unshift(syncedTx);
          txStateChanged = true;
        }
        currentPaymentTransactions = nextTxs;
      }
      if (txStateChanged) {
        notifyStoreUpdated('paymentTransactions');
      }
      notifyStoreUpdated('db_sync_status');
      return true;
    } catch (err: unknown) {
      currentDbSyncError =
        err instanceof Error
          ? err.message
          : 'Koneksi terputus saat menyimpan perubahan. Silakan coba lagi.';
      notifyStoreUpdated('db_sync_status');
      await store.hydrateFromServer(undefined, true);
      return false;
    }
  });

  syncQueue = task.catch(() => false);
  return task;
}

async function postPublicBookingToServer(booking: Booking): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/api/public/bookings', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...buildTenantHeaders(),
      },
      body: JSON.stringify({ booking }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      currentDbSyncError = String(
        json?.error || 'Gagal menyimpan pesanan. Silakan coba lagi.'
      );
      if (res.status === 503) currentDatabaseConnected = false;
      notifyStoreUpdated('db_sync_status');
      await store.hydrateFromServer(undefined, true);
      return false;
    }
    currentDbSyncError = null;
    currentDatabaseConnected = true;
    notifyStoreUpdated('db_sync_status');
    await store.hydrateFromServer(undefined, true);
    return true;
  } catch (err: unknown) {
    currentDbSyncError =
      err instanceof Error ? err.message : 'Gagal terhubung saat mengirim pesanan. Periksa koneksi Anda.';
    notifyStoreUpdated('db_sync_status');
    await store.hydrateFromServer(undefined, true);
    return false;
  }
}

async function postPublicReviewToServer(
  review: ClientReview
): Promise<'published' | 'moderated' | false> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/api/public/reviews', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...buildTenantHeaders(),
      },
      body: JSON.stringify({ review }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      currentDbSyncError = String(
        json?.error || 'Gagal menyimpan ulasan. Silakan coba lagi.'
      );
      if (res.status === 503) currentDatabaseConnected = false;
      notifyStoreUpdated('db_sync_status');
      await store.hydrateFromServer(undefined, true);
      return false;
    }
    const isPublished =
      typeof json?.isPublished === 'boolean'
        ? json.isPublished
        : !json?.requiresModeration;
    if (!isPublished) {
      currentReviews = currentReviews.map((r) =>
        r.id === review.id ? { ...r, isPublished: false } : r
      );
      notifyStoreUpdated('reviews');
    }
    currentDbSyncError = null;
    currentDatabaseConnected = true;
    notifyStoreUpdated('db_sync_status');
    await store.hydrateFromServer(undefined, true);
    return isPublished ? 'published' : 'moderated';
  } catch (err: unknown) {
    currentDbSyncError =
      err instanceof Error ? err.message : 'Gagal terhubung saat mengirim ulasan. Periksa koneksi Anda.';
    notifyStoreUpdated('db_sync_status');
    await store.hydrateFromServer(undefined, true);
    return false;
  }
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
  liveBookingProofs?: PublicBookingProof[];
  schedule?: ScheduleBlock[];
  profile?: MUAProfile;
  homepageConfig?: HomepageConfig;
  cashAccounts?: CashBankAccount[];
  paymentTransactions?: PaymentTransaction[];
  promotions?: Promotion[];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  addons?: PackageAddon[];
  expenses?: ExpenseItem[];
}

let currentBookedSlots: BookedSlotSummary[] | null = null;
let currentLiveBookingProofs: PublicBookingProof[] | null = null;
let lastVisibilityHydrateAt = 0;
let inFlightHydration: Promise<void> | null = null;
let inFlightHasToken = false;

function buildLiveBookingProofsFromBookings(bookings: Booking[]): PublicBookingProof[] {
  return [...bookings]
    .filter((b) => b.status !== 'cancelled')
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 15)
    .map((b, idx) => {
      const parts = String(b.clientName || '').trim().split(/\s+/).filter(Boolean);
      const firstName = parts[0] ? parts[0].slice(0, 24) : 'Pelanggan';
      const lastPart = parts.length > 1 ? parts[parts.length - 1] : '';
      const lastInitialMatch = lastPart.match(/[a-zA-Z0-9]/);
      const lastInitial = lastInitialMatch ? `${lastInitialMatch[0].toUpperCase()}.` : undefined;
      const packageId =
        b.cartItems?.[0]?.packageId || b.decorPackageId || undefined;
      const isVerified = Boolean(
        b.blCode ||
          Number(b.dpPaid) > 0 ||
          b.status === 'confirmed' ||
          b.status === 'completed' ||
          b.status === 'reminder_sent'
      );
      return {
        id: `proof_${idx}_${String(b.createdAt || '').slice(0, 10)}`,
        firstName,
        ...(lastInitial ? { lastInitial } : {}),
        ...(packageId ? { packageId } : {}),
        serviceName: String(b.serviceName || 'Paket Layanan').trim(),
        createdAt: String(b.createdAt || ''),
        isVerified,
      };
    });
}

export const store = {
  getFullSnapshot: (): Required<Omit<StoreSnapshot, 'bookedSlots' | 'liveBookingProofs'>> => ({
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
    addons: currentAddons,
    expenses: currentExpenses,
  }),

  getBookedSlots: () => currentBookedSlots,
  getLiveBookingProofs: (): PublicBookingProof[] =>
    currentLiveBookingProofs !== null
      ? currentLiveBookingProofs
      : buildLiveBookingProofsFromBookings(currentBookings),

  getSyncStatus: () => ({
    databaseConnected: currentDatabaseConnected,
    dbSyncError: currentDbSyncError,
  }),

  isHydrated: () => currentIsHydrated,
  getTenant: () => currentTenant,
  isTenantSuspended: () => currentTenantSuspended,

  clearDbSyncError: () => {
    currentDbSyncError = null;
    notifyStoreUpdated('db_sync_status');
  },

  applyPulledSnapshot: (data: StoreSnapshot) => {
    if (Array.isArray(data.packages)) {
      currentPackages = data.packages;
      notifyStoreUpdated('packages');
    }
    if (Array.isArray(data.portfolio)) {
      currentPortfolio = data.portfolio;
      notifyStoreUpdated('portfolio');
    }
    if (Array.isArray(data.reviews)) {
      currentReviews = data.reviews;
      notifyStoreUpdated('reviews');
    }
    if (Array.isArray(data.bookings)) {
      currentBookings = normalizeBookingsWithDocumentCodes(data.bookings, currentTenant.tenantCode);
      notifyStoreUpdated('bookings');
    }
    if (Array.isArray(data.bookedSlots)) {
      currentBookedSlots = data.bookedSlots;
      notifyStoreUpdated('bookedSlots');
    }
    if (Array.isArray(data.liveBookingProofs)) {
      currentLiveBookingProofs = data.liveBookingProofs;
      notifyStoreUpdated('liveBookingProofs');
    } else if (Array.isArray(data.bookings)) {
      currentLiveBookingProofs = null;
      notifyStoreUpdated('liveBookingProofs');
    }
    if (Array.isArray(data.schedule)) {
      currentSchedule = data.schedule;
      notifyStoreUpdated('schedule');
    }
    if (data.profile && typeof data.profile === 'object') {
      currentProfile = data.profile;
      setActiveDocumentTimezone(resolveTenantTimezone(currentProfile));
      notifyStoreUpdated('profile');
    }
    if (data.homepageConfig && typeof data.homepageConfig === 'object') {
      currentHomepageConfig = mergeHomepageConfig(data.homepageConfig);
      notifyStoreUpdated('homepage');
    }
    if (Array.isArray(data.cashAccounts)) {
      currentCashAccounts = data.cashAccounts;
      notifyStoreUpdated('cashAccounts');
    }
    if (Array.isArray(data.paymentTransactions)) {
      currentPaymentTransactions = data.paymentTransactions;
      notifyStoreUpdated('paymentTransactions');
    }
    if (Array.isArray(data.promotions)) {
      currentPromotions = data.promotions;
      notifyStoreUpdated('promotions');
    }
    if (Array.isArray(data.serviceCategories)) {
      currentServiceCategories = data.serviceCategories;
      notifyStoreUpdated('serviceCategories');
    }
    if (Array.isArray(data.eventTypes)) {
      currentEventTypes = data.eventTypes;
      notifyStoreUpdated('eventTypes');
    }
    if (Array.isArray(data.addons)) {
      currentAddons = data.addons;
      notifyStoreUpdated('addons');
    }
    if (Array.isArray(data.expenses)) {
      currentExpenses = data.expenses;
      notifyStoreUpdated('expenses');
    }
  },

  refreshFromServer: async (authToken?: string | null): Promise<void> => {
    return store.hydrateFromServer(authToken, true);
  },

  hydrateFromServer: async (authToken?: string | null, force = false): Promise<void> => {
    if (typeof window === 'undefined') return;
    const token = authToken !== undefined ? authToken : getAuthToken();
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
          credentials: 'same-origin',
          headers: buildAuthHeaders({}, token),
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          currentDatabaseConnected = false;
          currentDbSyncError = String(
            json?.databaseError || json?.error || 'Gagal memuat data. Silakan muat ulang halaman.'
          );
          notifyStoreUpdated('db_sync_status');
          return;
        }

        if (json?.databaseConnected === false) {
          currentDatabaseConnected = false;
          currentDbSyncError = String(
            json?.databaseError || 'Koneksi layanan data sedang tidak tersedia.'
          );
          notifyStoreUpdated('db_sync_status');
        } else {
          currentDatabaseConnected = true;
          currentDbSyncError = null;
          notifyStoreUpdated('db_sync_status');
        }

        const prevTenantId = currentTenant.id;
        if (json?.tenant && typeof json.tenant === 'object') {
          const t = json.tenant as Partial<TenantSummary>;
          const resolvedCode = normalizeTenantCode(t.tenantCode);
          currentTenant = {
            id: typeof t.id === 'string' && t.id ? t.id : 'default',
            tenantCode: resolvedCode,
            slug: typeof t.slug === 'string' && t.slug ? t.slug : 'default',
            name: typeof t.name === 'string' && t.name ? t.name : 'Aura Atelier Makeup',
            status: t.status === 'suspended' ? 'suspended' : 'active',
            plan: t.plan === 'starter' || t.plan === 'enterprise' ? t.plan : 'pro',
            primaryDomain: typeof t.primaryDomain === 'string' ? t.primaryDomain : '',
          };
          setActiveDocumentTenantCode(resolvedCode);
          notifyStoreUpdated('tenant');
        }
        currentTenantSuspended = Boolean(json?.tenantSuspended);
        notifyStoreUpdated('tenant');

        if (prevTenantId !== currentTenant.id || currentTenantSuspended) {
          currentPackages = [];
          currentPortfolio = [];
          currentReviews = [];
          currentBookings = [];
          currentBookedSlots = null;
          currentSchedule = [];
          currentCashAccounts = [];
          currentPaymentTransactions = [];
          currentPromotions = [];
          currentServiceCategories = [];
          currentEventTypes = [];
          currentAddons = [];
          currentExpenses = [];
          currentCart = [];
          currentRecentOrders = [];

          if (currentTenant.id === 'default' && !currentTenantSuspended) {
            currentProfile = INITIAL_PROFILE;
            setActiveDocumentTimezone(resolveTenantTimezone(currentProfile));
            currentHomepageConfig = INITIAL_HOMEPAGE_CONFIG;
          } else {
            currentProfile = {
              atelierName: currentTenant.name || '',
              artistName: '',
              tagline: '',
              bio: '',
              whatsappNumber: '',
              ownerNotificationPhone: '',
              instagramHandle: '',
              province: '',
              city: '',
              district: '',
              village: '',
              studioAddress: '',
              latitude: '',
              longitude: '',
              mapsUrl: '',
              operationalHours: '',
              dpPercentage: 30,
              portraitImage: '',
              heroImage: '',
              termsAndConditions: [],
              skinPrepTips: [],
            };
            currentHomepageConfig = {
              ...INITIAL_HOMEPAGE_CONFIG,
              portfolio: {
                ...INITIAL_HOMEPAGE_CONFIG.portfolio,
                sliderBeforeImage: '',
                sliderAfterImage: '',
              },
              blog: {
                ...INITIAL_HOMEPAGE_CONFIG.blog,
                posts: [],
              },
              footer: {
                ...INITIAL_HOMEPAGE_CONFIG.footer,
                copyrightText: `${currentTenant.name || 'Bisnis'}. Seluruh Hak Cipta Dilindungi.`,
              },
            };
          }

          if (prevTenantId !== currentTenant.id) {
            currentSettings = sanitizeSettings(INITIAL_SETTINGS);
            currentPublicTenantTemplateOverride = null;
            notifyStoreUpdated('settings');
          }

          notifyStoreUpdated('packages');
          notifyStoreUpdated('portfolio');
          notifyStoreUpdated('reviews');
          notifyStoreUpdated('bookings');
          notifyStoreUpdated('schedule');
          notifyStoreUpdated('cashAccounts');
          notifyStoreUpdated('paymentTransactions');
          notifyStoreUpdated('promotions');
          notifyStoreUpdated('serviceCategories');
          notifyStoreUpdated('eventTypes');
          notifyStoreUpdated('addons');
          notifyStoreUpdated('expenses');
          notifyStoreUpdated('profile');
          notifyStoreUpdated('homepage');
        }

        const serverData = (json?.data || {}) as StoreSnapshot;
        if (json?.roleScope === 'staff') {
          currentBookedSlots = null;
        }
        store.applyPulledSnapshot(serverData);

        if (json?.globalDocumentTemplates && typeof json.globalDocumentTemplates === 'object') {
          currentGlobalDocumentTemplates = sanitizeGlobalDocumentTemplatesConfig(
            json.globalDocumentTemplates
          );
          notifyStoreUpdated('documentTemplates');
        }

        if (json?.platformSeo && typeof json.platformSeo === 'object') {
          currentPlatformSeo = {
            defaultOgImage:
              typeof json.platformSeo.defaultOgImage === 'string'
                ? json.platformSeo.defaultOgImage
                : '',
            defaultTitleSuffix:
              typeof json.platformSeo.defaultTitleSuffix === 'string'
                ? json.platformSeo.defaultTitleSuffix
                : '',
            updatedAt:
              typeof json.platformSeo.updatedAt === 'string'
                ? json.platformSeo.updatedAt
                : undefined,
            updatedBy:
              typeof json.platformSeo.updatedBy === 'string'
                ? json.platformSeo.updatedBy
                : undefined,
          };
          notifyStoreUpdated('platformSeo');
        }

        if (
          json?.tenantDocumentTemplatesOverride &&
          typeof json.tenantDocumentTemplatesOverride === 'object'
        ) {
          currentPublicTenantTemplateOverride = sanitizeTenantDocumentTemplatesOverride(
            json.tenantDocumentTemplatesOverride
          );
          notifyStoreUpdated('documentTemplates');
        }

        if (typeof json?.appVersion === 'string' && json.appVersion.trim()) {
          const serverVer = normalizeChangelogVersion(json.appVersion.trim());
          const builtInVer = DEFAULT_CHANGELOG_ENTRIES[0]?.version || 'V1.0.14';
          currentAppVersion =
            compareChangelogVersionsDesc(serverVer, builtInVer) <= 0
              ? serverVer
              : builtInVer;
          notifyStoreUpdated('appVersion');
        }

        if (json?.roleScope === 'staff' && json?.integrations) {
          const serverTemplates = json.integrations.messageTemplates;
          const baseSettings = sanitizeSettings(INITIAL_SETTINGS);
          const mergedSettings: IntegrationSettings = sanitizeSettings({
            ...baseSettings,
            supabaseUrl:
              typeof json.integrations.supabaseUrl === 'string'
                ? json.integrations.supabaseUrl
                : '',
            supabaseAnonKey:
              typeof json.integrations.supabaseAnonKey === 'string'
                ? json.integrations.supabaseAnonKey
                : '',
            supabaseSyncEnabled: Boolean(json.integrations.supabaseSyncEnabled),
            r2AccountId:
              typeof json.integrations.r2AccountId === 'string'
                ? json.integrations.r2AccountId
                : '',
            r2BucketName:
              typeof json.integrations.r2BucketName === 'string'
                ? json.integrations.r2BucketName
                : '',
            r2PublicDomain:
              typeof json.integrations.r2PublicDomain === 'string'
                ? json.integrations.r2PublicDomain
                : '',
            hasTenantFonnteToken: Boolean(json.integrations.hasTenantFonnteToken),
            tenantFonnteTokenMasked: json.integrations.tenantFonnteTokenMasked || '',
            hasProviderFonnteToken: Boolean(json.integrations.hasProviderFonnteToken),
            fonnteTokenSource: json.integrations.fonnteTokenSource || 'none',
            autoSendConfirmation:
              json.integrations.autoSendConfirmation ?? baseSettings.autoSendConfirmation,
            autoSendReminderH3:
              json.integrations.autoSendReminderH3 ?? baseSettings.autoSendReminderH3,
            autoSendReminderH1:
              json.integrations.autoSendReminderH1 ?? baseSettings.autoSendReminderH1,
            reminderH3Template:
              serverTemplates?.reminder_h3?.content || baseSettings.reminderH3Template,
            reminderH1Template:
              serverTemplates?.reminder_h1?.content || baseSettings.reminderH1Template,
            reminderH0Template:
              serverTemplates?.reminder_h0?.content || baseSettings.reminderH0Template,
            messageTemplates: serverTemplates || baseSettings.messageTemplates,
            documentTemplatesOverride:
              json.integrations.documentTemplatesOverride ||
              json.tenantDocumentTemplatesOverride ||
              baseSettings.documentTemplatesOverride,
            changelogs: json.integrations.changelogs || baseSettings.changelogs,
          });
          currentSettings = mergedSettings;
          if (mergedSettings.changelogs?.[0]?.version) {
            const mergedVer = normalizeChangelogVersion(mergedSettings.changelogs[0].version);
            const builtInVer = DEFAULT_CHANGELOG_ENTRIES[0]?.version || 'V1.0.14';
            currentAppVersion =
              compareChangelogVersionsDesc(mergedVer, builtInVer) <= 0
                ? mergedVer
                : builtInVer;
          }
          notifyStoreUpdated('settings');
          notifyStoreUpdated('documentTemplates');
        }
      } catch (err: unknown) {
        currentDbSyncError =
          err instanceof Error ? err.message : 'Gagal terhubung ke layanan aplikasi.';
        notifyStoreUpdated('db_sync_status');
      } finally {
        inFlightHydration = null;
        inFlightHasToken = false;
        if (!currentIsHydrated) {
          currentIsHydrated = true;
          notifyStoreUpdated('hydrated');
        }
      }
    })();

    inFlightHydration = run;
    return run;
  },

  getPackages: () => currentPackages,
  savePackages: (pkgs: ServicePackage[]) => {
    currentPackages = pkgs;
    notifyStoreUpdated('packages');
    void syncToServerDirect({ packages: pkgs });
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
    notifyStoreUpdated('portfolio');
    void syncToServerDirect({ portfolio: items });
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
    notifyStoreUpdated('reviews');
    void syncToServerDirect({ reviews: revs });
  },
  addReview: (rev: ClientReview): Promise<'published' | 'moderated' | false> => {
    const next = [rev, ...currentReviews];
    currentReviews = next;
    notifyStoreUpdated('reviews');
    return postPublicReviewToServer(rev);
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
    notifyStoreUpdated('bookings');
    void syncToServerDirect({ bookings: books });
  },
  addBooking: (booking: Booking): Promise<boolean> => {
    const nowIso = booking.createdAt || new Date().toISOString();
    const authUser = getAuthUser();
    const isStaffCaller = Boolean(
      authUser && ['Super Admin', 'Owner', 'Admin'].includes(authUser.role)
    );
    const resolvedClientEmail =
      booking.clientEmail?.trim() ||
      (authUser?.role === 'Client' ? authUser.email : undefined);
    const enriched: Booking = {
      ...booking,
      clientEmail: resolvedClientEmail,
      clientCode: isShortClientCode(booking.clientCode)
        ? booking.clientCode!.trim().toUpperCase()
        : resolveClientCode(
            currentBookings,
            booking.clientPhone,
            resolvedClientEmail,
            nowIso,
            booking.clientName
          ),
      soCode:
        booking.soCode ||
        generateNextDocumentCode('SO', currentBookings, nowIso, undefined, currentTenant.tenantCode),
    };
    const next = [enriched, ...currentBookings];
    currentBookings = next;
    notifyStoreUpdated('bookings');
    if (getAuthToken() && isStaffCaller) {
      return syncToServerDirect({ bookings: next });
    }
    return postPublicBookingToServer(enriched);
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
        blCode: shouldAssignBL
          ? generateNextDocumentCode('BL', currentBookings, nowIso, undefined, currentTenant.tenantCode)
          : b.blCode,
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
    notifyStoreUpdated('schedule');
    void syncToServerDirect({ schedule: blocks });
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
    setActiveDocumentTimezone(resolveTenantTimezone(prof));
    notifyStoreUpdated('profile');
    void syncToServerDirect({ profile: prof });
  },

  getAppVersion: () => currentAppVersion,
  getGlobalDocumentTemplates: () => currentGlobalDocumentTemplates,
  setGlobalDocumentTemplates: (cfg: GlobalDocumentTemplatesConfig) => {
    currentGlobalDocumentTemplates = sanitizeGlobalDocumentTemplatesConfig(cfg);
    notifyStoreUpdated('documentTemplates');
  },
  getPlatformSeo: () => currentPlatformSeo,
  setPlatformSeo: (cfg: PlatformSeoConfig) => {
    currentPlatformSeo = {
      defaultOgImage: typeof cfg?.defaultOgImage === 'string' ? cfg.defaultOgImage : '',
      defaultTitleSuffix:
        typeof cfg?.defaultTitleSuffix === 'string' ? cfg.defaultTitleSuffix : '',
      updatedAt: cfg?.updatedAt,
      updatedBy: cfg?.updatedBy,
    };
    notifyStoreUpdated('platformSeo');
  },
  getEffectiveDocumentTemplate: (kind: DocumentTemplateKind) => {
    const override =
      currentSettings.documentTemplatesOverride || currentPublicTenantTemplateOverride;
    return resolveEffectiveDocumentTemplate(kind, currentGlobalDocumentTemplates, override);
  },
  getSettings: () => currentSettings,
  saveSettings: (settings: IntegrationSettings) => {
    const cleaned = sanitizeSettings(settings);
    currentSettings = cleaned;
    if (cleaned.documentTemplatesOverride) {
      currentPublicTenantTemplateOverride = cleaned.documentTemplatesOverride;
    }
    if (cleaned.changelogs?.[0]?.version) {
      currentAppVersion = cleaned.changelogs[0].version;
    }
    notifyStoreUpdated('settings');
    notifyStoreUpdated('documentTemplates');
  },

  getHomepageConfig: () => currentHomepageConfig,
  saveHomepageConfig: (config: HomepageConfig) => {
    currentHomepageConfig = mergeHomepageConfig(config);
    notifyStoreUpdated('homepage');
    void syncToServerDirect({ homepageConfig: currentHomepageConfig });
  },
  resetHomepageConfig: () => {
    currentHomepageConfig = INITIAL_HOMEPAGE_CONFIG;
    notifyStoreUpdated('homepage');
    void syncToServerDirect({ homepageConfig: INITIAL_HOMEPAGE_CONFIG });
  },

  getCashAccounts: () => currentCashAccounts,
  saveCashAccounts: (accounts: CashBankAccount[]) => {
    currentCashAccounts = accounts;
    notifyStoreUpdated('cashAccounts');
    void syncToServerDirect({ cashAccounts: accounts });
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
    notifyStoreUpdated('paymentTransactions');
    void syncToServerDirect({ paymentTransactions: txs });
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
    notifyStoreUpdated('promotions');
    void syncToServerDirect({ promotions: promos });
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

  getExpenses: () => currentExpenses,
  saveExpenses: (exps: ExpenseItem[]) => {
    currentExpenses = exps;
    notifyStoreUpdated('expenses');
    void syncToServerDirect({ expenses: exps });
  },
  addExpense: (exp: ExpenseItem) => {
    const next = [exp, ...currentExpenses];
    store.saveExpenses(next);
    return next;
  },
  updateExpense: (exp: ExpenseItem) => {
    const next = currentExpenses.map((e) => (e.id === exp.id ? exp : e));
    store.saveExpenses(next);
    return next;
  },
  deleteExpense: (id: string) => {
    const next = currentExpenses.filter((e) => e.id !== id);
    store.saveExpenses(next);
    return next;
  },

  getServiceCategories: () => currentServiceCategories,
  saveServiceCategories: (categories: ServiceCategoryItem[]) => {
    currentServiceCategories = categories;
    notifyStoreUpdated('serviceCategories');
    void syncToServerDirect({ serviceCategories: categories });
  },

  getEventTypes: () => currentEventTypes,
  saveEventTypes: (eventTypes: EventTypeItem[]) => {
    currentEventTypes = eventTypes;
    notifyStoreUpdated('eventTypes');
    void syncToServerDirect({ eventTypes });
  },

  getAddons: () => currentAddons,
  saveAddons: (addons: PackageAddon[]) => {
    currentAddons = addons;
    notifyStoreUpdated('addons');
    void syncToServerDirect({ addons });
  },

  getCart: () => currentCart,
  saveCart: (items: CartItem[]) => {
    currentCart = items;
    notifyStoreUpdated('cart');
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
    notifyStoreUpdated('recentOrders');
    return next;
  },
};

/**
 * Custom React Hook that automatically subscribes to runtime store updates hydrated from Supabase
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
  const [addons, setAddons] = useState<PackageAddon[]>(store.getAddons());
  const [cart, setCart] = useState<CartItem[]>(store.getCart());
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>(store.getRecentOrders());
  const [expenses, setExpenses] = useState<ExpenseItem[]>(store.getExpenses());
  const [appVersion, setAppVersion] = useState<string>(store.getAppVersion());
  const [globalDocumentTemplates, setGlobalDocumentTemplates] =
    useState<GlobalDocumentTemplatesConfig>(store.getGlobalDocumentTemplates());
  const [platformSeo, setPlatformSeo] = useState<PlatformSeoConfig>(store.getPlatformSeo());
  const [bookedSlots, setBookedSlots] = useState<BookedSlotSummary[] | null>(
    store.getBookedSlots()
  );
  const [liveBookingProofs, setLiveBookingProofs] = useState<PublicBookingProof[]>(
    store.getLiveBookingProofs()
  );
  const [syncStatus, setSyncStatus] = useState(store.getSyncStatus());
  const [isHydrated, setIsHydrated] = useState<boolean>(store.isHydrated());
  const [tenant, setTenant] = useState<TenantSummary>(store.getTenant());
  const [tenantSuspended, setTenantSuspended] = useState<boolean>(store.isTenantSuspended());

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
      setAddons([...store.getAddons()]);
      setCart([...store.getCart()]);
      setRecentOrders([...store.getRecentOrders()]);
      setExpenses([...store.getExpenses()]);
      setAppVersion(store.getAppVersion());
      setGlobalDocumentTemplates(store.getGlobalDocumentTemplates());
      setPlatformSeo({ ...store.getPlatformSeo() });
      const nextSlots = store.getBookedSlots();
      setBookedSlots(nextSlots ? [...nextSlots] : null);
      setLiveBookingProofs([...store.getLiveBookingProofs()]);
      setSyncStatus({ ...store.getSyncStatus() });
      setIsHydrated(store.isHydrated());
      setTenant({ ...store.getTenant() });
      setTenantSuspended(store.isTenantSuspended());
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
    liveBookingProofs,
    schedule,
    profile,
    settings,
    homepageConfig,
    globalDocumentTemplates,
    platformSeo,
    cashAccounts,
    paymentTransactions,
    promotions,
    serviceCategories,
    eventTypes,
    addons,
    cart,
    recentOrders,
    expenses,
    appVersion,
    isHydrated,
    tenant,
    tenantSuspended,
    databaseConnected: syncStatus.databaseConnected,
    dbSyncError: syncStatus.dbSyncError,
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

export interface PublicPaymentHistoryItem {
  id: string;
  receiptCode: string;
  date: string;
  amount: number;
  method: 'Transfer Bank' | 'Tunai' | 'QRIS';
  category: 'dp' | 'pelunasan' | string;
  accountName: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  receiptUrl?: string;
  senderName?: string;
  rejectionReason?: string;
  verifiedAt?: string;
  createdAt: string;
}

export function isTxVerified(tx: Pick<PaymentTransaction, 'verificationStatus'>): boolean {
  return !tx.verificationStatus || tx.verificationStatus === 'verified';
}

export async function lookupPublicOrder(
  orderCode: string,
  phone: string
): Promise<{
  ok: boolean;
  booking?: Booking;
  bankAccounts?: CashBankAccount[];
  paymentHistory?: PublicPaymentHistoryItem[];
  error?: string;
}> {
  const cleanCode = orderCode.trim().toUpperCase();
  const normPhone = normalizePhoneCompare(phone);
  if (!cleanCode || !normPhone) {
    return { ok: false, error: 'Masukkan kode pesanan dan nomor WhatsApp dengan lengkap.' };
  }

  try {
    const res = await fetch('/api/public/orders/lookup', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...buildTenantHeaders(),
      },
      body: JSON.stringify({ orderCode: cleanCode, phone: normPhone }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.booking) {
      return {
        ok: true,
        booking: json.booking as Booking,
        bankAccounts: Array.isArray(json.bankAccounts)
          ? (json.bankAccounts as CashBankAccount[])
          : undefined,
        paymentHistory: Array.isArray(json.paymentHistory)
          ? (json.paymentHistory as PublicPaymentHistoryItem[])
          : [],
      };
    }
    return {
      ok: false,
      error: String(
        json?.error ||
          'Pesanan tidak ditemukan. Pastikan Kode Order dan Nomor WhatsApp sesuai saat checkout.'
      ),
    };
  } catch {
    return {
      ok: false,
      error: 'Gagal terhubung untuk memeriksa pesanan. Silakan coba beberapa saat lagi.',
    };
  }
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
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...buildTenantHeaders(),
      },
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
      await store.hydrateFromServer(undefined, true);
      return { ok: true, booking: updated, url: String(json.url || updated.paymentReceiptUrl || '') };
    }
    return {
      ok: false,
      error: String(
        json?.error ||
          'Gagal mengunggah bukti transfer. Pastikan kode pesanan dan nomor WhatsApp sesuai.'
      ),
    };
  } catch {
    return {
      ok: false,
      error: 'Gagal terhubung saat mengunggah bukti transfer. Silakan coba lagi.',
    };
  }
}

export async function submitPublicOrderPaymentProof(params: {
  orderCode: string;
  phone: string;
  receiptUrl: string;
  amount: number;
  method: 'Transfer Bank' | 'Tunai' | 'QRIS';
  category: 'dp' | 'pelunasan';
  accountId?: string;
  selectedBankName?: string;
  senderName?: string;
  notes?: string;
}): Promise<{
  ok: boolean;
  transaction?: PublicPaymentHistoryItem;
  booking?: Booking;
  ownerNotified?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/public/orders/submit-payment-proof', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...buildTenantHeaders(),
      },
      body: JSON.stringify({
        ...params,
        orderCode: params.orderCode.trim().toUpperCase(),
        phone: normalizePhoneCompare(params.phone),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      await store.hydrateFromServer(undefined, true);
      return {
        ok: true,
        transaction: json.transaction as PublicPaymentHistoryItem,
        booking: json.booking as Booking,
        ownerNotified: Boolean(json.ownerNotified),
      };
    }
    return {
      ok: false,
      error: String(json?.error || 'Gagal mengirim bukti pembayaran. Silakan coba lagi.'),
    };
  } catch {
    return {
      ok: false,
      error: 'Gagal terhubung saat mengirim bukti pembayaran. Silakan coba lagi.',
    };
  }
}

export interface AdminNotificationItem {
  id: string;
  type: 'payment_pending' | 'booking_pending' | 'cancellation_pending';
  title: string;
  subtitle: string;
  refCode: string;
  amount: number;
  createdAt: string;
  targetTab: 'payment-receive' | 'sales-order' | 'approvals';
}

export interface AdminNotificationsPayload {
  ok: boolean;
  tenantId: string;
  pendingPaymentsCount: number;
  pendingBookingsCount: number;
  pendingCancellationsCount: number;
  totalUnread: number;
  items: AdminNotificationItem[];
  latestSignature: string;
}

export async function fetchAdminNotifications(
  authToken: string
): Promise<AdminNotificationsPayload | null> {
  if (!authToken) return null;
  try {
    const res = await fetch('/api/admin/notifications', {
      method: 'GET',
      credentials: 'same-origin',
      headers: buildAuthHeaders({}, authToken),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json?.ok) return null;
    return {
      ok: true,
      tenantId: String(json.tenantId || 'default'),
      pendingPaymentsCount: Number(json.pendingPaymentsCount) || 0,
      pendingBookingsCount: Number(json.pendingBookingsCount) || 0,
      pendingCancellationsCount: Number(json.pendingCancellationsCount) || 0,
      totalUnread: Number(json.totalUnread) || 0,
      items: Array.isArray(json.items) ? (json.items as AdminNotificationItem[]) : [],
      latestSignature: String(json.latestSignature || '0|0|0|'),
    };
  } catch {
    return null;
  }
}

export async function requestBookingCancellation(params: {
  authToken: string;
  bookingId: string;
  reason: string;
  refundPolicy: 'forfeit' | 'percent' | 'custom' | 'full';
  refundPercent: number;
  refundAmount: number;
  refundAccountId?: string;
  refundMethod?: 'Transfer Bank' | 'Tunai' | 'QRIS';
  refundDate?: string;
  sendWhatsApp?: boolean;
}): Promise<{
  ok: boolean;
  mode?: 'requested' | 'cancelled';
  booking?: Booking;
  refundTransaction?: PaymentTransaction | null;
  rejectedPendingCount?: number;
  clientNotified?: boolean;
  ownerNotified?: boolean;
  error?: string;
}> {
  if (!params.authToken) return { ok: false, error: 'Sesi login diperlukan.' };
  try {
    const res = await fetch(
      `/api/bookings/${encodeURIComponent(params.bookingId)}/cancel`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, params.authToken),
        body: JSON.stringify({
          reason: params.reason,
          refundPolicy: params.refundPolicy,
          refundPercent: params.refundPercent,
          refundAmount: params.refundAmount,
          refundAccountId: params.refundAccountId,
          refundMethod: params.refundMethod,
          refundDate: params.refundDate,
          sendWhatsApp: params.sendWhatsApp !== false,
        }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      if (json.booking) {
        const updated = json.booking as Booking;
        currentBookings = currentBookings.map((b) => (b.id === updated.id ? updated : b));
        notifyStoreUpdated('bookings');
      }
      if (json.refundTransaction) {
        const rfTx = json.refundTransaction as PaymentTransaction;
        currentPaymentTransactions = [
          rfTx,
          ...currentPaymentTransactions.filter((t) => t.id !== rfTx.id),
        ];
        notifyStoreUpdated('payments');
      }
      return {
        ok: true,
        mode: json.mode as 'requested' | 'cancelled',
        booking: json.booking as Booking,
        refundTransaction: (json.refundTransaction as PaymentTransaction) || null,
        rejectedPendingCount: Number(json.rejectedPendingCount) || 0,
        clientNotified: Boolean(json.clientNotified),
        ownerNotified: Boolean(json.ownerNotified),
      };
    }
    return { ok: false, error: String(json?.error || 'Gagal mengajukan pembatalan acara.') };
  } catch {
    return { ok: false, error: 'Gagal terhubung saat mengajukan pembatalan acara.' };
  }
}

export async function reviewBookingCancellation(params: {
  authToken: string;
  bookingId: string;
  action: 'approve' | 'reject';
  reviewNotes?: string;
  refundPolicy?: 'forfeit' | 'percent' | 'custom' | 'full';
  refundPercent?: number;
  refundAmount?: number;
  refundAccountId?: string;
  refundMethod?: 'Transfer Bank' | 'Tunai' | 'QRIS';
  refundDate?: string;
  sendWhatsApp?: boolean;
}): Promise<{
  ok: boolean;
  action?: 'approve' | 'reject';
  booking?: Booking;
  createdExpense?: ExpenseItem | null;
  refundTransaction?: PaymentTransaction | null;
  rejectedPendingCount?: number;
  clientNotified?: boolean;
  ownerNotified?: boolean;
  requesterNotified?: boolean;
  error?: string;
}> {
  if (!params.authToken) return { ok: false, error: 'Sesi login diperlukan.' };
  try {
    const res = await fetch(
      `/api/bookings/${encodeURIComponent(params.bookingId)}/cancel-approval`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, params.authToken),
        body: JSON.stringify({
          action: params.action,
          reviewNotes: params.reviewNotes,
          refundPolicy: params.refundPolicy,
          refundPercent: params.refundPercent,
          refundAmount: params.refundAmount,
          refundAccountId: params.refundAccountId,
          refundMethod: params.refundMethod,
          refundDate: params.refundDate,
          sendWhatsApp: params.sendWhatsApp,
        }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      if (json.booking) {
        const updated = json.booking as Booking;
        currentBookings = currentBookings.map((b) => (b.id === updated.id ? updated : b));
        notifyStoreUpdated('bookings');
      }
      if (json.createdExpense) {
        const crExp = json.createdExpense as ExpenseItem;
        currentExpenses = [crExp, ...currentExpenses.filter((e) => e.id !== crExp.id)];
        notifyStoreUpdated('expenses');
      }
      if (json.refundTransaction) {
        const rfTx = json.refundTransaction as PaymentTransaction;
        currentPaymentTransactions = [
          rfTx,
          ...currentPaymentTransactions.filter((t) => t.id !== rfTx.id),
        ];
        notifyStoreUpdated('payments');
      }
      if (params.action === 'approve') {
        void store.hydrateFromServer(params.authToken, true);
      }
      return {
        ok: true,
        action: json.action as 'approve' | 'reject',
        booking: json.booking as Booking,
        createdExpense: (json.createdExpense as ExpenseItem) || null,
        refundTransaction: (json.refundTransaction as PaymentTransaction) || null,
        rejectedPendingCount: Number(json.rejectedPendingCount) || 0,
        clientNotified: Boolean(json.clientNotified),
        ownerNotified: Boolean(json.ownerNotified),
        requesterNotified: Boolean(json.requesterNotified),
      };
    }
    return { ok: false, error: String(json?.error || 'Gagal memproses approval pembatalan.') };
  } catch {
    return { ok: false, error: 'Gagal terhubung saat memproses persetujuan pembatalan.' };
  }
}

export async function disburseRefundExpense(params: {
  authToken: string;
  expenseId: string;
  receiptUrl: string;
  bankReference: string;
  cashAccountId?: string;
  refundMethod?: 'Transfer Bank' | 'Tunai' | 'QRIS';
  date?: string;
  description?: string;
  sendWhatsApp?: boolean;
}): Promise<{
  ok: boolean;
  expense?: ExpenseItem;
  booking?: Booking | null;
  refundTransaction?: PaymentTransaction | null;
  clientNotified?: boolean;
  ownerNotified?: boolean;
  error?: string;
}> {
  if (!params.authToken) return { ok: false, error: 'Sesi login diperlukan.' };
  try {
    const res = await fetch(
      `/api/expenses/${encodeURIComponent(params.expenseId)}/disburse-refund`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, params.authToken),
        body: JSON.stringify({
          receiptUrl: params.receiptUrl,
          bankReference: params.bankReference,
          cashAccountId: params.cashAccountId,
          refundMethod: params.refundMethod,
          date: params.date,
          description: params.description,
          sendWhatsApp: params.sendWhatsApp !== false,
        }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      if (json.expense) {
        const updatedExp = json.expense as ExpenseItem;
        currentExpenses = currentExpenses.some((e) => e.id === updatedExp.id)
          ? currentExpenses.map((e) => (e.id === updatedExp.id ? updatedExp : e))
          : [updatedExp, ...currentExpenses];
        notifyStoreUpdated('expenses');
      }
      if (json.booking) {
        const updatedBooking = json.booking as Booking;
        currentBookings = currentBookings.map((b) =>
          b.id === updatedBooking.id ? updatedBooking : b
        );
        notifyStoreUpdated('bookings');
      }
      if (json.refundTransaction) {
        const rfTx = json.refundTransaction as PaymentTransaction;
        currentPaymentTransactions = [
          rfTx,
          ...currentPaymentTransactions.filter((t) => t.id !== rfTx.id),
        ];
        notifyStoreUpdated('payments');
      }
      void store.hydrateFromServer(params.authToken, true);
      return {
        ok: true,
        expense: json.expense as ExpenseItem,
        booking: (json.booking as Booking) || null,
        refundTransaction: (json.refundTransaction as PaymentTransaction) || null,
        clientNotified: Boolean(json.clientNotified),
        ownerNotified: Boolean(json.ownerNotified),
      };
    }
    return { ok: false, error: String(json?.error || 'Gagal mencairkan refund.') };
  } catch {
    return { ok: false, error: 'Gagal terhubung saat mencairkan refund.' };
  }
}

export async function verifyPaymentTransaction(params: {
  authToken: string;
  txId: string;
  action: 'verify' | 'reject';
  rejectionReason?: string;
  amount?: number;
  accountId?: string;
  method?: 'Transfer Bank' | 'QRIS' | 'Tunai';
  category?: 'dp' | 'pelunasan';
  date?: string;
  notes?: string;
}): Promise<{
  ok: boolean;
  transaction?: PaymentTransaction;
  booking?: Booking;
  blNewlyIssued?: boolean;
  clientNotified?: boolean;
  ownerNotified?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/payments/${encodeURIComponent(params.txId)}/verify`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, params.authToken),
      body: JSON.stringify({
        action: params.action,
        rejectionReason: params.rejectionReason,
        amount: params.amount,
        accountId: params.accountId,
        method: params.method,
        category: params.category,
        date: params.date,
        notes: params.notes,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      await store.hydrateFromServer(params.authToken, true);
      return {
        ok: true,
        transaction: json.transaction as PaymentTransaction,
        booking: json.booking as Booking | undefined,
        blNewlyIssued: Boolean(json.blNewlyIssued),
        clientNotified: Boolean(json.clientNotified),
        ownerNotified: Boolean(json.ownerNotified),
      };
    }
    return {
      ok: false,
      error: String(json?.error || 'Gagal memverifikasi pembayaran.'),
    };
  } catch {
    return {
      ok: false,
      error: 'Gagal terhubung saat memverifikasi pembayaran.',
    };
  }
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
