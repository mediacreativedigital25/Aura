import React, { useState, useEffect } from 'react';
import {
  Booking,
  BookingCategory,
  ServicePackage,
  PortfolioItem,
  ClientReview,
  ScheduleBlock,
  MUAProfile,
  IntegrationSettings,
  ReminderLog,
  HomepageConfig,
  AuthUser,
  UserRole,
  RundownItem,
  CashBankAccount,
  PaymentTransaction,
  Promotion,
  ServiceCategoryItem,
  EventTypeItem,
  MessageTemplateKey,
} from '../../types/mua';
import {
  INITIAL_HOMEPAGE_CONFIG,
  INITIAL_CASH_ACCOUNTS,
  INITIAL_SERVICE_CATEGORIES,
  INITIAL_EVENT_TYPES,
} from '../../data/initialData';
import { HomepageSettingsEditor } from './HomepageSettingsEditor';
import { StudioProfileEditor } from './StudioProfileEditor';
import { UserManagementPanel } from './UserManagementPanel';
import { PaymentPanel } from './PaymentPanel';
import { PromotionsPanel } from './PromotionsPanel';
import { PackageCatalogMetaPanel } from './PackageCatalogMetaPanel';
import { ServiceCheckoutCatalogPanel } from './ServiceCheckoutCatalogPanel';
import { MessageTemplatesPanel } from './MessageTemplatesPanel';
import { BookingModal } from '../BookingModal';
import { InvoiceModal } from '../InvoiceModal';
import { RundownModal } from '../RundownModal';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { store } from '../../lib/store';
import {
  formatRupiah,
  formatIndonesianDate,
  generateTemplateMessage,
  createDirectWhatsAppUrl,
  sendFonnteMessage,
  testFonnteConnection,
} from '../../lib/fonnte';
import {
  MESSAGE_TEMPLATE_DEFINITIONS,
  computeBookingOverdueDays,
  getEffectiveTemplateForBooking,
  mergeMessageTemplates,
} from '../../lib/messageTemplates';
import {
  EXTRA_MAKEUP_FEE_PER_PERSON,
  getBookingCategoryBreakdown,
  getBookingCategoryLabel,
  getPackageDivision,
  resolveBookingCategory,
} from '../../lib/bookingCategories';
import { generateNextDocumentCode } from '../../lib/documentCodes';
import { SUPABASE_SQL_MIGRATION, testSupabaseConnection, type SupabaseTableStatus } from '../../lib/supabase';
import {
  LayoutDashboard,
  CalendarCheck2,
  CalendarDays,
  Tag,
  Layers,
  FileText,
  Clock,
  Image as ImageIcon,
  MessageSquare,
  Settings,
  LogOut,
  Plus,
  Trash2,
  Edit,
  Send,
  ExternalLink,
  Copy,
  Check,
  Search,
  Lock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Database,
  Cloud,
  MessageCircle,
  ArrowLeft,
  Globe,
  LayoutTemplate,
  Upload,
  Users,
  KeyRound,
  Eye,
  EyeOff,
  UserCheck,
  Star,
  Menu,
  X,
  Receipt,
  Printer,
  CheckCircle2,
  MapPin,
  Wallet,
  Landmark,
  BarChart3,
  CreditCard,
  FolderKanban,
  CalendarHeart,
  RefreshCw,
  Building2,
} from 'lucide-react';

interface AdminDashboardProps {
  isOpen?: boolean;
  initialTab?: string;
  onClose?: () => void;
  onNavigateToPublic?: () => void;
  bookings: Booking[];
  packages: ServicePackage[];
  portfolio: PortfolioItem[];
  reviews: ClientReview[];
  schedule: ScheduleBlock[];
  profile: MUAProfile;
  settings: IntegrationSettings;
  homepageConfig?: HomepageConfig;
  onUpdateBookingStatus: (id: string, status: Booking['status']) => void;
  onAddReminderLog: (bookingId: string, log: ReminderLog) => void;
  onAddPackage: (pkg: ServicePackage) => void;
  onUpdatePackage: (pkg: ServicePackage) => void;
  onDeletePackage: (id: string) => void;
  onAddPortfolio: (item: PortfolioItem) => void;
  onDeletePortfolio: (id: string) => void;
  onToggleReviewPublish: (id: string) => void;
  onReplyReview: (id: string, reply: string) => void;
  onDeleteReview: (id: string) => void;
  onAddScheduleBlock: (block: ScheduleBlock) => void;
  onRemoveScheduleBlock: (date: string) => void;
  onUpdateProfile: (prof: MUAProfile) => void;
  onUpdateSettings: (settings: IntegrationSettings) => void;
  onUpdateHomepageConfig?: (config: HomepageConfig) => void;
  onResetHomepageConfig?: () => void;
  onSubmitReview?: (rev: Omit<ClientReview, 'id' | 'createdAt' | 'isPublished'>) => void;
  onBookingCreated?: (booking: Booking) => void;
  onUpdateBooking?: (booking: Booking) => void;
  cashAccounts?: CashBankAccount[];
  paymentTransactions?: PaymentTransaction[];
  onAddCashAccount?: (acc: CashBankAccount) => void;
  onDeleteCashAccount?: (id: string) => void;
  onAddPaymentTransaction?: (tx: PaymentTransaction) => void;
  onDeletePaymentTransaction?: (id: string) => void;
  promotions?: Promotion[];
  onSavePromotions?: (promos: Promotion[]) => void;
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  onSaveServiceCategories?: (categories: ServiceCategoryItem[]) => void;
  onSaveEventTypes?: (eventTypes: EventTypeItem[]) => void;
}

type TabType =
  | 'overview'
  | 'sales-new'
  | 'bookings'
  | 'invoices'
  | 'promotions'
  | 'payment-bills'
  | 'payment-receive'
  | 'payment-cashbank'
  | 'payment-reports'
  | 'schedule'
  | 'packages'
  | 'package-categories'
  | 'package-event-types'
  | 'services'
  | 'portfolio'
  | 'reviews'
  | 'settings-profile'
  | 'settings-homepage'
  | 'settings-users'
  | 'settings-templates'
  | 'settings'
  | 'account-security'
  | 'client-bookings'
  | 'client-reviews'
  | 'client-services';

function mapUrlToTab(slug: string): TabType | null {
  const s = slug.toLowerCase();
  if (s === 'penjualan' || s === 'sales' || s === 'sales-new') return 'sales-new';
  if (s === 'bookings' || s === 'pesanan') return 'bookings';
  if (s === 'invoices' || s === 'faktur') return 'invoices';
  if (s === 'promotions' || s === 'promo') return 'promotions';
  if (s === 'keuangan' || s === 'finance' || s === 'payment' || s === 'payment-reports') return 'payment-reports';
  if (s === 'jadwal' || s === 'schedule') return 'schedule';
  if (s === 'paket' || s === 'packages') return 'packages';
  if (s === 'portofolio' || s === 'portfolio') return 'portfolio';
  if (s === 'ulasan' || s === 'reviews') return 'reviews';
  if (s === 'pengaturan' || s === 'settings' || s === 'settings-profile') return 'settings-profile';
  
  const validTabs: TabType[] = [
    'overview', 'sales-new', 'bookings', 'invoices', 'promotions',
    'payment-bills', 'payment-receive', 'payment-cashbank', 'payment-reports',
    'schedule', 'packages', 'package-categories', 'package-event-types',
    'services', 'portfolio', 'reviews', 'settings-profile', 'settings-homepage',
    'settings-users', 'settings-templates', 'settings', 'account-security',
    'client-bookings', 'client-reviews', 'client-services'
  ];
  if (validTabs.includes(s as TabType)) {
    return s as TabType;
  }
  return null;
}

function mapTabToUrl(tab: TabType): string {
  if (tab === 'sales-new') return 'penjualan';
  if (tab === 'bookings') return 'pesanan';
  if (tab === 'invoices') return 'faktur';
  if (tab === 'payment-reports') return 'keuangan';
  if (tab === 'schedule') return 'jadwal';
  if (tab === 'packages') return 'paket';
  if (tab === 'portfolio') return 'portofolio';
  if (tab === 'reviews') return 'ulasan';
  if (tab === 'settings-profile') return 'pengaturan';
  return tab;
}

function getDashboardSubTab(): string {
  if (typeof window === 'undefined') return 'overview';
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  
  const pathMatch = path.match(/^\/dashboard\/([a-z0-9-_]+)/i);
  if (pathMatch) return pathMatch[1];

  const hashMatch = hash.match(/^#\/?dashboard\/([a-z0-9-_]+)/i);
  if (hashMatch) return hashMatch[1];

  return 'overview';
}

const AUTH_TOKEN_KEY = 'aura_auth_token';
const AUTH_USER_KEY = 'aura_auth_user';

function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    return token && token.trim() ? token : null;
  } catch {
    return null;
  }
}

function getStoredUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) return null;
    const raw = localStorage.getItem(AUTH_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  isOpen = true,
  initialTab,
  onClose,
  onNavigateToPublic,
  bookings,
  packages,
  portfolio,
  reviews,
  schedule,
  profile,
  settings,
  homepageConfig = INITIAL_HOMEPAGE_CONFIG,
  onUpdateBookingStatus,
  onAddReminderLog,
  onAddPackage,
  onUpdatePackage,
  onDeletePackage,
  onAddPortfolio,
  onDeletePortfolio,
  onToggleReviewPublish,
  onReplyReview,
  onDeleteReview,
  onAddScheduleBlock,
  onRemoveScheduleBlock,
  onUpdateProfile,
  onUpdateSettings,
  onUpdateHomepageConfig,
  onResetHomepageConfig,
  onSubmitReview,
  onBookingCreated,
  onUpdateBooking,
  cashAccounts = INITIAL_CASH_ACCOUNTS,
  paymentTransactions = [],
  onAddCashAccount,
  onDeleteCashAccount,
  onAddPaymentTransaction,
  onDeletePaymentTransaction,
  promotions = [],
  onSavePromotions,
  serviceCategories = INITIAL_SERVICE_CATEGORIES,
  eventTypes = INITIAL_EVENT_TYPES,
  onSaveServiceCategories,
  onSaveEventTypes,
}) => {
  // Authentication State persisted in browser localStorage with silent server verification
  const [authToken, setAuthToken] = useState<string | null>(() => getStoredToken());
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => getStoredUser());
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loginIdentifier, setLoginIdentifier] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [registerName, setRegisterName] = useState<string>('');
  const [registerUsername, setRegisterUsername] = useState<string>('');
  const [registerEmail, setRegisterEmail] = useState<string>('');
  const [registerPassword, setRegisterPassword] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState<boolean>(false);
  const [isSyncingDb, setIsSyncingDb] = useState<boolean>(false);

  // Invoicing, Rundown, Detail & Receipt States
  const [selectedInvoiceBooking, setSelectedInvoiceBooking] = useState<Booking | null>(null);
  const [selectedRundownBooking, setSelectedRundownBooking] = useState<Booking | null>(null);
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null);
  const [selectedSalesOrderDetail, setSelectedSalesOrderDetail] = useState<Booking | null>(null);
  const [selectedBookingListDetail, setSelectedBookingListDetail] = useState<Booking | null>(null);
  const [editingBookingData, setEditingBookingData] = useState<Booking | null>(null);
  const [createInvoiceModalOpen, setCreateInvoiceModalOpen] = useState<boolean>(false);

  const handleConfirmSOToBookingList = (booking: Booking) => {
    const nowIso = new Date().toISOString();
    const blCode = booking.blCode || generateNextDocumentCode('BL', bookings, nowIso);
    const updated: Booking = {
      ...booking,
      blCode,
      soConfirmedAt: booking.soConfirmedAt || nowIso,
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
    };
    if (onUpdateBooking) {
      onUpdateBooking(updated);
    } else {
      onUpdateBookingStatus(booking.id, updated.status);
    }
    setSelectedSalesOrderDetail(updated);

    // Automatic Fonnte dispatch when order_confirmed template is active
    const confirmedTpl = getEffectiveTemplateForBooking(
      'order_confirmed',
      settings,
      updated,
      profile
    );
    if (confirmedTpl.enabled && authToken && envDiagnostics?.hasFonnteToken) {
      sendFonnteMessage(authToken, updated.clientPhone, confirmedTpl.rendered).then((res) => {
        if (res.status) {
          onAddReminderLog(updated.id, {
            id: `log-${Date.now()}`,
            timestamp: new Date().toISOString(),
            type: 'order_confirmed',
            channel: 'fonnte_api',
            recipientPhone: updated.clientPhone,
            recipientName: updated.clientName,
            status: 'delivered',
            snippet: `Notifikasi pesanan terkonfirmasi (${blCode}) terkirim otomatis via Fonnte`,
          });
        }
      });
    }
  };

  const handleConfirmBookingToInvoice = (booking: Booking) => {
    const nowIso = new Date().toISOString();
    const blCode = booking.blCode || generateNextDocumentCode('BL', bookings, nowIso);
    const inCode = booking.inCode || generateNextDocumentCode('IN', bookings, nowIso);
    const updated: Booking = {
      ...booking,
      blCode,
      inCode,
      blConfirmedAt: booking.blConfirmedAt || nowIso,
      inCreatedAt: booking.inCreatedAt || nowIso,
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
    };
    if (onUpdateBooking) {
      onUpdateBooking(updated);
    } else {
      onUpdateBookingStatus(booking.id, updated.status);
    }
    setSelectedBookingListDetail(updated);
  };

  const handleSaveRundown = (bookingId: string, rundown: RundownItem[], assistant?: string) => {
    const target = bookings.find((b) => b.id === bookingId);
    if (!target) return;
    const updated: Booking = {
      ...target,
      rundown,
      assignedAssistant: assistant !== undefined ? assistant : target.assignedAssistant,
    };
    if (onUpdateBooking) {
      onUpdateBooking(updated);
    }
    if (selectedRundownBooking?.id === bookingId) {
      setSelectedRundownBooking(updated);
    }
  };

  // Background token verification & cross-tab sync
  useEffect(() => {
    if (!authToken) return;
    let isCancelled = false;

    fetch('/api/auth/me', {
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Sesi kedaluwarsa atau tidak valid');
        }
        return res.json();
      })
      .then((data) => {
        if (!isCancelled && data?.user) {
          setCurrentUser(data.user);
          store.hydrateFromServer(authToken);
          try {
            localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
          } catch {
            // ignore localStorage quota
          }
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setAuthToken(null);
          setCurrentUser(null);
          try {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            localStorage.removeItem(AUTH_USER_KEY);
          } catch {
            // ignore
          }
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [authToken]);

  // Sync across tabs
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === AUTH_TOKEN_KEY) {
        setAuthToken(e.newValue);
        if (!e.newValue) {
          setCurrentUser(null);
        }
      } else if (e.key === AUTH_USER_KEY) {
        if (e.newValue) {
          try {
            setCurrentUser(JSON.parse(e.newValue));
          } catch {
            setCurrentUser(null);
          }
        } else {
          setCurrentUser(null);
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Active Tab & Setting Dropdown state (auto-select Client view if user is client)
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    const initialUser = getStoredUser();
    if (initialUser?.role === 'Client') return 'client-services';
    if (initialTab) {
      const mapped = mapUrlToTab(initialTab);
      if (mapped) return mapped;
    }
    const subTab = getDashboardSubTab();
    if (subTab && subTab !== 'overview') {
      const mapped = mapUrlToTab(subTab);
      if (mapped) return mapped;
    }
    return 'overview';
  });

  // Sync activeTab to URL history
  useEffect(() => {
    const tabSlug = mapTabToUrl(activeTab);
    const targetPath = tabSlug === 'overview' ? '/dashboard/' : `/dashboard/${tabSlug}`;
    if (window.location.pathname !== targetPath) {
      try {
        window.history.pushState({}, '', targetPath);
      } catch {
        // ignore
      }
    }
  }, [activeTab]);
  const [openMenuGroup, setOpenMenuGroup] = useState<'sales' | 'payment' | 'packages' | 'setting' | null>(null);
  const salesDropdownOpen = openMenuGroup === 'sales';
  const paymentDropdownOpen = openMenuGroup === 'payment';
  const packagesDropdownOpen = openMenuGroup === 'packages';
  const settingDropdownOpen = openMenuGroup === 'setting';
  const [profileDropdownOpen, setProfileDropdownOpen] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Search & Filter state for Sales Orders, Booking List & Invoices
  const [bookingFilterStatus, setBookingFilterStatus] = useState<string>('all');
  const [salesCategoryFilter, setSalesCategoryFilter] = useState<'all' | 'decor' | 'makeup' | 'both'>('all');
  const [bookingSearch, setBookingSearch] = useState<string>('');
  const [soSearch, setSoSearch] = useState<string>('');
  const [invoiceSearch, setInvoiceSearch] = useState<string>('');
  const [packageDivisionFilter, setPackageDivisionFilter] = useState<string>('all');
  const [packageEventFilter, setPackageEventFilter] = useState<string>('all');

  // Reminder Dispatcher Modal
  const [reminderModalBooking, setReminderModalBooking] = useState<Booking | null>(null);
  const [selectedReminderType, setSelectedReminderType] = useState<MessageTemplateKey>('reminder_h3');
  const [reminderDispatchStatus, setReminderDispatchStatus] = useState<string>('');
  const [isSendingFonnte, setIsSendingFonnte] = useState<boolean>(false);

  // New Block Schedule & Calendar state
  const [blockDate, setBlockDate] = useState<string>('');
  const [blockReason, setBlockReason] = useState<string>('');
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });

  // Dashboard Booking Modal state
  const [isBookingModalOpen, setIsBookingModalOpen] = useState<boolean>(false);
  const [selectedPkgForDashboardBooking, setSelectedPkgForDashboardBooking] = useState<ServicePackage | null>(null);

  // New Package Modal
  const [packageModalOpen, setPackageModalOpen] = useState<boolean>(false);
  const [editingPkg, setEditingPkg] = useState<ServicePackage | null>(null);
  const [pkgName, setPkgName] = useState<string>('');
  const [pkgCategory, setPkgCategory] = useState<ServicePackage['category']>('wedding');
  const [pkgDivision, setPkgDivision] = useState<string>('makeup');
  const [pkgPrice, setPkgPrice] = useState<number>(3500000);
  const [pkgDuration, setPkgDuration] = useState<number>(3);
  const [pkgDescription, setPkgDescription] = useState<string>('');
  const [pkgInclusions, setPkgInclusions] = useState<string[]>(['']);
  const [pkgImage, setPkgImage] = useState<string>('');

  // New Portfolio Modal
  const [portfolioModalOpen, setPortfolioModalOpen] = useState<boolean>(false);
  const [portTitle, setPortTitle] = useState<string>('');
  const [portCategory, setPortCategory] = useState<ServicePackage['category']>('wedding');
  const [portClient, setPortClient] = useState<string>('');
  const [portDate, setPortDate] = useState<string>('');
  const [portImage, setPortImage] = useState<string>('/src/assets/images/mua_hero_bridal_1796544176700.jpg');
  const [portBeforeImage, setPortBeforeImage] = useState<string>('');
  const [portLook, setPortLook] = useState<string>('');
  const [portProducts, setPortProducts] = useState<string>('Dior, Charlotte Tilbury, NARS');
  const [portDesc, setPortDesc] = useState<string>('');

  // Settings form states
  const [autoSendConfirmation, setAutoSendConfirmation] = useState<boolean>(
    Boolean(settings.autoSendConfirmation)
  );
  const [autoSendReminderH3, setAutoSendReminderH3] = useState<boolean>(
    Boolean(settings.autoSendReminderH3)
  );
  const [autoSendReminderH1, setAutoSendReminderH1] = useState<boolean>(
    Boolean(settings.autoSendReminderH1)
  );
  const [fonnteStatus, setFonnteStatus] = useState<string>('');
  const [fonnteBusy, setFonnteBusy] = useState<boolean>(false);
  const [supabaseUrl, setSupabaseUrl] = useState<string>(settings.supabaseUrl);
  const [supabaseAnonKey, setSupabaseAnonKey] = useState<string>(settings.supabaseAnonKey);
  const [supabaseSyncEnabled, setSupabaseSyncEnabled] = useState<boolean>(
    Boolean(settings.supabaseSyncEnabled)
  );
  const [supabaseStatus, setSupabaseStatus] = useState<string>('');
  const [supabaseTablesStatus, setSupabaseTablesStatus] = useState<SupabaseTableStatus[]>([]);
  const [supabaseBusy, setSupabaseBusy] = useState<boolean>(false);
  const [r2Bucket, setR2Bucket] = useState<string>(settings.r2BucketName);
  const [r2AccountId, setR2AccountId] = useState<string>(settings.r2AccountId);
  const [r2PublicDomain, setR2PublicDomain] = useState<string>(settings.r2PublicDomain);
  const [r2Status, setR2Status] = useState<string>('');
  const [r2Busy, setR2Busy] = useState<boolean>(false);
  const [envDiagnostics, setEnvDiagnostics] = useState<{
    hasFonnteToken?: boolean;
    hasSupabaseUrl?: boolean;
    hasSupabaseAnonKey?: boolean;
    hasSupabaseServiceRole?: boolean;
    hasR2AccountId?: boolean;
    hasR2BucketName?: boolean;
    hasR2PublicDomain?: boolean;
    hasR2AccessKeyId?: boolean;
    hasR2SecretAccessKey?: boolean;
  } | null>(null);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [fonnteSaveNotice, setFonnteSaveNotice] = useState<string>('');

  // Client Portal Review Submission State
  const [clientReviewEvent, setClientReviewEvent] = useState<string>('Bridal / Wedding');
  const [clientReviewRating, setClientReviewRating] = useState<number>(5);
  const [clientReviewComment, setClientReviewComment] = useState<string>('');
  const [clientReviewNotice, setClientReviewNotice] = useState<string>('');

  // Review Reply State
  const [replyingReviewId, setReplyingReviewId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<string>('');

  if (isOpen === false) return null;

  // Handle Username / Email + Password Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier,
          password: loginPassword,
        }),
      });
      const rawText = await res.text();
      let data: { error?: string; token?: string; user?: AuthUser } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.token || !data.user) {
        setAuthError(
          data.error ||
            (res.ok
              ? 'Respons server autentikasi tidak valid.'
              : `Gagal masuk (HTTP ${res.status}). Silakan coba lagi.`)
        );
        return;
      }
      setAuthToken(data.token);
      setCurrentUser(data.user);
      try {
        localStorage.setItem(AUTH_TOKEN_KEY, data.token);
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
      } catch (err) {
        console.warn('Gagal menyimpan sesi ke localStorage:', err);
      }
      await store.hydrateFromServer(data.token, true);
      setActiveTab(data.user?.role === 'Client' ? 'client-services' : 'sales-new');
      setLoginPassword('');
    } catch {
      setAuthError('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Handle Public Client Registration
  const handleRegisterClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: registerName,
          username: registerUsername,
          email: registerEmail,
          password: registerPassword,
        }),
      });
      const rawText = await res.text();
      let data: { error?: string; token?: string; user?: AuthUser } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.token || !data.user) {
        setAuthError(
          data.error ||
            (res.ok
              ? 'Respons server pendaftaran tidak valid.'
              : `Pendaftaran gagal (HTTP ${res.status}).`)
        );
        return;
      }
      setAuthToken(data.token);
      setCurrentUser(data.user);
      try {
        localStorage.setItem(AUTH_TOKEN_KEY, data.token);
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
      } catch (err) {
        console.warn('Gagal menyimpan sesi registrasi ke localStorage:', err);
      }
      await store.hydrateFromServer(data.token, true);
      setActiveTab('client-services');
      setRegisterPassword('');
    } catch {
      setAuthError('Tidak dapat terhubung ke server pendaftaran.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setCurrentUser(null);
    setLoginPassword('');
    setAuthError('');
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
    } catch (err) {
      console.warn('Gagal menghapus sesi dari localStorage:', err);
    }
  };

  // Metrics calculation
  const totalRevenue = bookings.reduce((sum, b) => (b.status !== 'cancelled' ? sum + b.totalPrice : sum), 0);
  const totalDpCollected = bookings.reduce((sum, b) => (b.status !== 'cancelled' ? sum + b.dpPaid : sum), 0);
  const confirmedBookings = bookings.filter((b) => b.status === 'confirmed');
  const pendingBookings = bookings.filter((b) => b.status === 'pending');

  // Filter bookings
  const filteredBookings = bookings.filter((b) => {
    const matchStatus = bookingFilterStatus === 'all' || b.status === bookingFilterStatus;
    const cat = resolveBookingCategory(b);
    const matchCategory = salesCategoryFilter === 'all' || cat === salesCategoryFilter;
    const q = bookingSearch.trim().toLowerCase();
    const matchSearch =
      !q ||
      b.clientName.toLowerCase().includes(q) ||
      (b.partnerName || '').toLowerCase().includes(q) ||
      (b.blCode || '').toLowerCase().includes(q) ||
      (b.clientCode || '').toLowerCase().includes(q) ||
      (b.decorEventType || '').toLowerCase().includes(q) ||
      (b.socialMediaHandle || '').toLowerCase().includes(q) ||
      b.bookingCode.toLowerCase().includes(q) ||
      b.serviceName.toLowerCase().includes(q);
    return matchStatus && matchCategory && matchSearch;
  });

  // Handle Send Reminder / Template Message
  const handleDispatchReminder = async (viaFonnte: boolean) => {
    if (!reminderModalBooking) return;

    const overdueDays = computeBookingOverdueDays(reminderModalBooking);
    const message = generateTemplateMessage(
      selectedReminderType,
      reminderModalBooking,
      profile,
      settings,
      {
        overdueDays: overdueDays > 0 ? overdueDays : undefined,
      }
    );
    const tplMeta = MESSAGE_TEMPLATE_DEFINITIONS.find((d) => d.key === selectedReminderType);
    const tplLabel = tplMeta?.label || selectedReminderType;

    if (viaFonnte) {
      if (!authToken) {
        setReminderDispatchStatus('Sesi staff diperlukan untuk mengirim via gateway server Fonnte.');
        return;
      }

      setIsSendingFonnte(true);
      setReminderDispatchStatus('Menghubungi Fonnte Server Gateway...');

      const res = await sendFonnteMessage(
        authToken,
        reminderModalBooking.clientPhone,
        message
      );

      setIsSendingFonnte(false);
      if (res.status) {
        setReminderDispatchStatus(`${tplLabel} berhasil dikirim via Fonnte Server Gateway!`);
        onAddReminderLog(reminderModalBooking.id, {
          id: `log-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: selectedReminderType,
          channel: 'fonnte_api',
          recipientPhone: reminderModalBooking.clientPhone,
          recipientName: reminderModalBooking.clientName,
          status: 'delivered',
          snippet: `${tplLabel} terkirim via Fonnte Server`,
        });
      } else {
        setReminderDispatchStatus(`Gagal mengirim via Fonnte: ${res.message}. Anda bisa membuka via WhatsApp Langsung di bawah.`);
      }
    } else {
      // Direct WhatsApp link
      const url = createDirectWhatsAppUrl(reminderModalBooking.clientPhone, message);
      window.open(url, '_blank');
      onAddReminderLog(reminderModalBooking.id, {
        id: `log-${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: selectedReminderType,
        channel: 'whatsapp_direct',
        recipientPhone: reminderModalBooking.clientPhone,
        recipientName: reminderModalBooking.clientName,
        status: 'opened_link',
        snippet: `${tplLabel} dibuka via tautan WhatsApp langsung`,
      });
      setReminderDispatchStatus('Pesan dibuka di WhatsApp Web/App!');
    }
  };

  // Test Fonnte in settings via server proxy
  const handleTestFonnte = async () => {
    setFonnteBusy(true);
    setFonnteStatus('Memeriksa status perangkat Fonnte di server...');
    try {
      const res = await testFonnteConnection(authToken);
      setFonnteStatus(res.message);
    } finally {
      setFonnteBusy(false);
    }
  };

  // Save Fonnte automation toggles (token stays strictly in server env)
  const handleSaveFonnteAutomation = async () => {
    if (!authToken) return;
    setFonnteBusy(true);
    setFonnteSaveNotice('');
    try {
      const mergedTemplates = mergeMessageTemplates(settings);
      mergedTemplates.order_created = {
        ...mergedTemplates.order_created,
        enabled: autoSendConfirmation,
      };
      mergedTemplates.reminder_h3 = {
        ...mergedTemplates.reminder_h3,
        enabled: autoSendReminderH3,
      };
      mergedTemplates.reminder_h1 = {
        ...mergedTemplates.reminder_h1,
        enabled: autoSendReminderH1,
      };

      const res = await fetch('/api/integrations/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          autoSendConfirmation,
          autoSendReminderH3,
          autoSendReminderH1,
          messageTemplates: mergedTemplates,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFonnteStatus(data.error || 'Gagal menyimpan pengaturan otomasi Fonnte.');
        return;
      }
      if (data.env) setEnvDiagnostics(data.env);
      onUpdateSettings({
        ...settings,
        autoSendConfirmation,
        autoSendReminderH3,
        autoSendReminderH1,
        messageTemplates: mergedTemplates,
      });
      setFonnteSaveNotice('Pengaturan otomasi Fonnte berhasil disimpan.');
      setTimeout(() => setFonnteSaveNotice(''), 3000);
    } catch {
      setFonnteStatus('Gagal terhubung ke server.');
    } finally {
      setFonnteBusy(false);
    }
  };

  // Load server env diagnostics when opening Settings
  useEffect(() => {
    if (!authToken || !currentUser || !['Super Admin', 'Owner'].includes(currentUser.role)) {
      return;
    }
    fetch('/api/integrations/status', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.env) setEnvDiagnostics(data.env);
        if (data.config) {
          if (data.config.supabaseUrl) setSupabaseUrl(data.config.supabaseUrl);
          if (data.config.supabaseAnonKey) setSupabaseAnonKey(data.config.supabaseAnonKey);
          if (data.config.supabaseSyncEnabled !== undefined) {
            setSupabaseSyncEnabled(Boolean(data.config.supabaseSyncEnabled));
          }
          if (data.config.r2AccountId) setR2AccountId(data.config.r2AccountId);
          if (data.config.r2BucketName) setR2Bucket(data.config.r2BucketName);
          if (data.config.r2PublicDomain) setR2PublicDomain(data.config.r2PublicDomain);
          if (data.config.autoSendConfirmation !== undefined) {
            setAutoSendConfirmation(Boolean(data.config.autoSendConfirmation));
          }
          if (data.config.autoSendReminderH3 !== undefined) {
            setAutoSendReminderH3(Boolean(data.config.autoSendReminderH3));
          }
          if (data.config.autoSendReminderH1 !== undefined) {
            setAutoSendReminderH1(Boolean(data.config.autoSendReminderH1));
          }
        }
      })
      .catch(() => {});
  }, [authToken, currentUser]);

  // Save Supabase config to server & settings
  const handleSaveSupabase = async (nextAutoSync = supabaseSyncEnabled) => {
    if (!authToken) return;
    setSupabaseBusy(true);
    setSupabaseStatus('Menyimpan konfigurasi Supabase...');
    try {
      const res = await fetch('/api/integrations/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          supabaseUrl,
          supabaseAnonKey,
          supabaseSyncEnabled: nextAutoSync,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSupabaseStatus(data.error || 'Gagal menyimpan konfigurasi Supabase.');
        return;
      }
      if (data.env) setEnvDiagnostics(data.env);
      onUpdateSettings({
        ...settings,
        supabaseUrl: data.config?.supabaseUrl ?? supabaseUrl,
        supabaseAnonKey: data.config?.supabaseAnonKey ?? supabaseAnonKey,
        supabaseSyncEnabled: Boolean(nextAutoSync),
      });
      setSupabaseStatus('Konfigurasi Database Supabase berhasil disimpan.');
    } catch {
      setSupabaseStatus('Gagal terhubung ke server saat menyimpan konfigurasi.');
    } finally {
      setSupabaseBusy(false);
    }
  };

  // Test Supabase in settings
  const handleTestSupabase = async () => {
    setSupabaseBusy(true);
    setSupabaseStatus('Menghubungi database Supabase & memeriksa tabel...');
    try {
      const res = await testSupabaseConnection(supabaseUrl, supabaseAnonKey, authToken);
      setSupabaseStatus(res.message);
      setSupabaseTablesStatus(res.tables || []);
    } finally {
      setSupabaseBusy(false);
    }
  };

  // Push all local/server data to Supabase
  const handlePushSupabase = async () => {
    if (!authToken) return;
    setSupabaseBusy(true);
    setSupabaseStatus('Mengirim seluruh data ke database Supabase...');
    try {
      const res = await fetch('/api/supabase/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          supabaseUrl,
          supabaseAnonKey,
          data: store.getFullSnapshot(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSupabaseStatus(data.message || data.error || 'Gagal sinkronisasi ke Supabase.');
        return;
      }
      const c = data.counts || {};
      setSupabaseStatus(
        `Berhasil push ke Supabase (${c.packages ?? 0} paket, ${c.bookings ?? 0} penjualan/BL/IN, ${c.portfolio ?? 0} portofolio, ${c.paymentTransactions ?? 0} transaksi kas).`
      );
    } catch {
      setSupabaseStatus('Gagal menghubungi endpoint sinkronisasi Supabase.');
    } finally {
      setSupabaseBusy(false);
    }
  };

  // Pull data from Supabase to local & server DB
  const handlePullSupabase = async () => {
    if (!authToken) return;
    setSupabaseBusy(true);
    setSupabaseStatus('Menarik data terbaru dari Supabase...');
    try {
      const res = await fetch('/api/supabase/pull', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          supabaseUrl,
          supabaseAnonKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSupabaseStatus(data.message || data.error || 'Gagal menarik data dari Supabase.');
        return;
      }
      if (data.data) {
        store.applyPulledSnapshot(data.data);
      }
      setSupabaseStatus('Data berhasil ditarik dari Supabase dan diperbarui di aplikasi.');
    } catch {
      setSupabaseStatus('Gagal menghubungi endpoint pull Supabase.');
    } finally {
      setSupabaseBusy(false);
    }
  };

  // Save R2 config to server & settings
  const handleSaveR2 = async () => {
    if (!authToken) return;
    setR2Busy(true);
    setR2Status('Menyimpan konfigurasi Cloudflare R2...');
    try {
      const res = await fetch('/api/integrations/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          r2AccountId,
          r2BucketName: r2Bucket,
          r2PublicDomain,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setR2Status(data.error || 'Gagal menyimpan konfigurasi R2.');
        return;
      }
      if (data.env) setEnvDiagnostics(data.env);
      onUpdateSettings({
        ...settings,
        r2AccountId: data.config?.r2AccountId ?? r2AccountId,
        r2BucketName: data.config?.r2BucketName ?? r2Bucket,
        r2PublicDomain: data.config?.r2PublicDomain ?? r2PublicDomain,
      });
      setR2Status('Pengaturan Cloudflare R2 berhasil disimpan.');
    } catch {
      setR2Status('Gagal menyimpan konfigurasi R2.');
    } finally {
      setR2Busy(false);
    }
  };

  // Test Cloudflare R2 bucket connection
  const handleTestR2 = async () => {
    if (!authToken) return;
    setR2Busy(true);
    setR2Status('Menguji koneksi ke bucket Cloudflare R2...');
    try {
      const res = await fetch('/api/r2/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          r2AccountId,
          r2BucketName: r2Bucket,
        }),
      });
      const data = await res.json();
      setR2Status(data.message || data.error || 'Selesai menguji R2.');
    } catch {
      setR2Status('Gagal menghubungi endpoint uji Cloudflare R2.');
    } finally {
      setR2Busy(false);
    }
  };

  // Copy SQL script
  const handleCopySql = () => {
    navigator.clipboard.writeText(SUPABASE_SQL_MIGRATION);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 3000);
  };

  // Save Package Handler
  const handleSavePackage = (e: React.FormEvent) => {
    e.preventDefault();
    const inclusions = pkgInclusions
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const downPaymentMin = Math.round(pkgPrice * 0.3);

    if (editingPkg) {
      onUpdatePackage({
        ...editingPkg,
        name: pkgName,
        category: pkgCategory,
        serviceDivision: pkgDivision,
        price: pkgPrice,
        durationHours: pkgDuration,
        description: pkgDescription,
        inclusions: inclusions.length > 0 ? inclusions : editingPkg.inclusions,
        downPaymentMin,
        image: pkgImage.trim() || undefined,
      });
    } else {
      const newPkg: ServicePackage = {
        id: `pkg-${Date.now()}`,
        name: pkgName,
        category: pkgCategory,
        serviceDivision: pkgDivision,
        price: pkgPrice,
        durationHours: pkgDuration,
        downPaymentMin,
        description: pkgDescription,
        inclusions: inclusions.length > 0 ? inclusions : ['Full Complexion Flawless', 'Hair/Hijab Styling'],
        image: pkgImage.trim() || undefined,
      };
      onAddPackage(newPkg);
    }

    setPackageModalOpen(false);
    setEditingPkg(null);
  };

  // Save Portfolio Handler
  const handleSavePortfolio = (e: React.FormEvent) => {
    e.preventDefault();
    const products = portProducts
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const newItem: PortfolioItem = {
      id: `port-${Date.now()}`,
      title: portTitle,
      category: portCategory,
      clientName: portClient || 'Klien Privat',
      date: portDate || new Date().toISOString().split('T')[0],
      image: portImage,
      beforeImage: portBeforeImage || undefined,
      makeupLook: portLook || 'Soft Glam Glow',
      complexionType: 'Normal to Dry / Velvet Skin',
      productsUsed: products,
      description: portDesc,
      isFeatured: true,
    };

    onAddPortfolio(newItem);
    setPortfolioModalOpen(false);
    setPortTitle('');
    setPortClient('');
    setPortBeforeImage('');
    setPortDesc('');
  };

  // Block Schedule Handler
  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockDate || !blockReason) return;
    onAddScheduleBlock({
      date: blockDate,
      reason: blockReason,
      isFullDayBlocked: true,
    });
    setBlockDate('');
    setBlockReason('');
  };

  const handleBackToPublic =
    onNavigateToPublic ||
    onClose ||
    (() => {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

  // If Not Authenticated: Full Page Username/Email + Password Login & Client Registration Screen
  if (!currentUser || !authToken) {
    return (
      <div className="min-h-screen w-full bg-[#FAF8F5] flex flex-col justify-between selection:bg-stone-200">
        {/* Auth Page Top Header */}
        <header className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between border-b border-stone-200/80">
          <div className="flex items-center gap-2.5">
            {profile.brandLogo && (
              <img
                src={profile.brandLogo}
                alt={`Logo ${profile.atelierName}`}
                className="h-8 w-auto max-w-24 object-contain shrink-0 rounded"
              />
            )}
            <span className="font-serif text-2xl text-stone-900 tracking-tight">
              {profile.atelierName}
            </span>
            <span className="text-xs uppercase tracking-widest text-stone-600 font-semibold hidden sm:inline">
              · Portal &amp; Dashboard
            </span>
          </div>

          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleBackToPublic();
            }}
            className="px-3.5 py-2 text-xs font-medium text-stone-700 hover:text-stone-950 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Beranda</span>
          </a>
        </header>

        {/* Centered Login / Register Card */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-6 my-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-8 shadow-lg border border-stone-200">
            <div className="text-center mb-6">
              <div className="w-12 h-12 bg-stone-900 text-stone-900 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-xs">
                <Lock className="w-5 h-5" />
              </div>
              <h3 className="font-serif text-3xl font-normal text-stone-900">
                {authMode === 'login' ? 'Masuk ke Akun' : 'Daftar Akun Client'}
              </h3>
              <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                {authMode === 'login'
                  ? 'Masuk menggunakan email atau username sesuai peran Anda di atelier.'
                  : 'Buat akun Client untuk memantau pesanan rias dan membagikan ulasan.'}
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 rounded-xl mb-6 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                }}
                className={`py-2 rounded-lg transition-colors ${
                  authMode === 'login'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                }}
                className={`py-2 rounded-lg transition-colors ${
                  authMode === 'register'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Daftar Client
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {authError}
              </div>
            )}

            {authMode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Email atau Username
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="contoh: 64.iklas@gmail.com"
                    value={loginIdentifier}
                    onChange={(e) => {
                      setLoginIdentifier(e.target.value);
                      setAuthError('');
                    }}
                    className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-stone-400 text-stone-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Masukkan password"
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        setAuthError('');
                      }}
                      className="w-full px-3.5 py-2.5 pr-10 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-stone-400 text-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={handleBackToPublic}
                    className="w-full sm:w-1/2 py-2.5 text-xs font-medium text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors"
                  >
                    Kembali
                  </button>
                  <button
                    type="submit"
                    disabled={isAuthSubmitting}
                    className="w-full sm:w-1/2 py-2.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors shadow-xs disabled:opacity-60"
                  >
                    {isAuthSubmitting ? 'Memverifikasi...' : 'Masuk Sekarang'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterClient} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Nama lengkap Anda"
                    value={registerName}
                    onChange={(e) => setRegisterName(e.target.value)}
                    className="w-full px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-stone-400 text-stone-900"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      Username *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="contoh: nadiaputri"
                      value={registerUsername}
                      onChange={(e) => setRegisterUsername(e.target.value)}
                      className="w-full px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-stone-400 text-stone-900 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      Email *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="nama@email.com"
                      value={registerEmail}
                      onChange={(e) => setRegisterEmail(e.target.value)}
                      className="w-full px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-stone-400 text-stone-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Password *
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
                    className="w-full px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-stone-400 text-stone-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isAuthSubmitting}
                  className="w-full py-2.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors shadow-xs disabled:opacity-60 mt-2"
                >
                  {isAuthSubmitting ? 'Mendaftarkan...' : 'Buat Akun Client'}
                </button>
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-stone-100 text-center">
              <p className="text-[11px] text-stone-400 mb-2">Role Akses Sistem</p>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-medium">
                <span className="px-2 py-0.5 rounded bg-stone-900 text-stone-900">Super Admin</span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">Owner</span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">Admin</span>
                <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700">Client</span>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Footer */}
        <footer className="w-full text-center py-4 text-xs text-stone-400 border-t border-stone-200/60">
          <p>&copy; {new Date().getFullYear()} {profile.atelierName}. Autentikasi Role-Based Access Control.</p>
        </footer>
      </div>
    );
  }

  // Role Permission Flags
  const isClientRole = currentUser.role === 'Client';
  const canManageSettings =
    currentUser.role === 'Super Admin' || currentUser.role === 'Owner';
  const canOperateStudio = !isClientRole;

  // Enforce safe activeTab per role
  const allowedTabsForRole: TabType[] = isClientRole
    ? ['client-services', 'client-bookings', 'client-reviews', 'account-security']
    : canManageSettings
    ? [
        'overview',
        'sales-new',
        'bookings',
        'invoices',
        'promotions',
        'payment-bills',
        'payment-receive',
        'payment-cashbank',
        'payment-reports',
        'schedule',
        'packages',
        'package-categories',
        'package-event-types',
        'services',
        'portfolio',
        'reviews',
        'settings-profile',
        'settings-homepage',
        'settings-users',
        'settings-templates',
        'settings',
        'client-services',
        'account-security',
      ]
    : [
        'overview',
        'sales-new',
        'bookings',
        'invoices',
        'promotions',
        'payment-bills',
        'payment-receive',
        'payment-cashbank',
        'payment-reports',
        'schedule',
        'packages',
        'package-categories',
        'package-event-types',
        'services',
        'portfolio',
        'reviews',
        'client-services',
        'account-security',
      ];

  const effectiveTab: TabType = allowedTabsForRole.includes(activeTab)
    ? activeTab
    : isClientRole
    ? 'client-services'
    : 'overview';

  const roleBadgeClass: Record<UserRole, string> = {
    'Super Admin': 'bg-amber-50 text-amber-800 border border-amber-200/80',
    Owner: 'bg-amber-50 text-amber-800 border border-amber-200/80',
    Admin: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80',
    Client: 'bg-stone-100 text-stone-700 border border-stone-200',
  };

  const clientPersonalBookings = bookings.filter((b) => {
    const emailMatch =
      b.clientEmail &&
      b.clientEmail.toLowerCase() === currentUser.email.toLowerCase();
    const nameMatch = b.clientName
      .toLowerCase()
      .includes(currentUser.name.toLowerCase());
    return Boolean(emailMatch || nameMatch);
  });

  // Authenticated: Full Dashboard / Client Portal Page
  return (
    <div className="h-screen w-full bg-gradient-to-br from-[#FAF8F5] via-[#F8F6F0] to-[#F4EFEA] flex flex-col md:flex-row font-sans text-stone-800 selection:bg-stone-200 overflow-hidden">
      {/* MOBILE SIDEBAR BACKDROP */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-stone-950/60 z-40 md:hidden backdrop-blur-xs transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR NAVIGATION - Clean Warm Alabaster Editorial */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 md:w-64 h-full md:h-screen bg-white text-stone-800 flex flex-col shrink-0 transform transition-transform duration-200 ease-in-out md:translate-x-0 md:static border-r border-stone-200 overflow-hidden ${
          isMobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        {/* Studio branding header (shrink-0) */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {profile.brandLogo && (
              <img
                src={profile.brandLogo}
                alt={`Logo ${profile.atelierName}`}
                className="h-8 w-auto max-w-16 object-contain shrink-0 rounded-lg border border-stone-200 bg-stone-50 p-0.5"
              />
            )}
            <div className="min-w-0">
              <h4 className="font-serif text-lg text-stone-900 font-normal leading-tight truncate">
                {profile.atelierName}
              </h4>
            </div>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 text-base leading-none transition-colors"
            title="Tutup Menu"
          >
            &times;
          </button>
        </div>

        {/* Navigation Menu Links (flex-1 overflow-y-auto min-h-0) */}
        <nav className="p-3 space-y-1 text-[13px] font-medium flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
          {canOperateStudio && (
            <>
              <button
                onClick={() => {
                  setActiveTab('overview');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'overview'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <LayoutDashboard
                  className={`w-4 h-4 ${
                    effectiveTab === 'overview'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Dashboard</span>
              </button>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuGroup((prev) => (prev === 'sales' ? null : 'sales'))
                  }
                  className={`group w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors text-left ${
                    effectiveTab === 'sales-new' ||
                    effectiveTab === 'bookings' ||
                    effectiveTab === 'invoices' ||
                    effectiveTab === 'promotions'
                      ? 'bg-stone-100 text-stone-900 font-semibold'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Receipt
                      className={`w-4 h-4 ${
                        effectiveTab === 'sales-new' ||
                        effectiveTab === 'bookings' ||
                        effectiveTab === 'invoices' ||
                        effectiveTab === 'promotions'
                          ? 'text-amber-700'
                          : 'text-stone-400 group-hover:text-stone-700'
                      }`}
                    />
                    <span>Penjualan</span>
                  </div>
                  {salesDropdownOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-stone-500" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                  )}
                </button>

                <div
                  className={`grid transition-all duration-300 ease-in-out ${
                    salesDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden ml-4 pl-3 border-l-2 border-stone-200 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('sales-new');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'sales-new'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <Plus
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'sales-new'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Penjualan Baru</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('bookings');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'bookings'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <CalendarCheck2
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'bookings'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Booking List</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('invoices');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'invoices'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <FileText
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'invoices'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Invoice + Print Faktur</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('promotions');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'promotions'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <Tag
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'promotions'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Promosi</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuGroup((prev) => (prev === 'payment' ? null : 'payment'))
                  }
                  className={`group w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors text-left ${
                    effectiveTab === 'payment-bills' ||
                    effectiveTab === 'payment-receive' ||
                    effectiveTab === 'payment-cashbank' ||
                    effectiveTab === 'payment-reports'
                      ? 'bg-stone-100 text-stone-900 font-semibold'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Wallet
                      className={`w-4 h-4 ${
                        effectiveTab === 'payment-bills' ||
                        effectiveTab === 'payment-receive' ||
                        effectiveTab === 'payment-cashbank' ||
                        effectiveTab === 'payment-reports'
                          ? 'text-amber-700'
                          : 'text-stone-400 group-hover:text-stone-700'
                      }`}
                    />
                    <span>Pembayaran</span>
                  </div>
                  {paymentDropdownOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-stone-500" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                  )}
                </button>

                <div
                  className={`grid transition-all duration-300 ease-in-out ${
                    paymentDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden ml-4 pl-3 border-l-2 border-stone-200 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-bills');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'payment-bills'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <Receipt
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-bills'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>List Tagihan</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-receive');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'payment-receive'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <CreditCard
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-receive'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Terima pembayaran</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-cashbank');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'payment-cashbank'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <Landmark
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-cashbank'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Kas / Bank</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-reports');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'payment-reports'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <BarChart3
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-reports'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Laporan</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                onClick={() => {
                  setActiveTab('schedule');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'schedule'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <CalendarDays
                  className={`w-4 h-4 ${
                    effectiveTab === 'schedule'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Kalender &amp; Ketersediaan</span>
              </button>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuGroup((prev) => (prev === 'packages' ? null : 'packages'))
                  }
                  className={`group w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors text-left ${
                    effectiveTab === 'packages' ||
                    effectiveTab === 'package-categories' ||
                    effectiveTab === 'package-event-types'
                      ? 'bg-stone-100 text-stone-900 font-semibold'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Tag
                      className={`w-4 h-4 ${
                        effectiveTab === 'packages' ||
                        effectiveTab === 'package-categories' ||
                        effectiveTab === 'package-event-types'
                          ? 'text-amber-700'
                          : 'text-stone-400 group-hover:text-stone-700'
                      }`}
                    />
                    <span>Paket &amp; Harga</span>
                  </div>
                  {packagesDropdownOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-stone-500" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                  )}
                </button>

                <div
                  className={`grid transition-all duration-300 ease-in-out ${
                    packagesDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden ml-4 pl-3 border-l-2 border-stone-200 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('packages');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'packages'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <Tag
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'packages'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Daftar Harga</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('package-categories');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'package-categories'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <FolderKanban
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'package-categories'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Kategori</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('package-event-types');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                        effectiveTab === 'package-event-types'
                          ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <CalendarHeart
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'package-event-types'
                            ? 'text-stone-900'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Jenis Acara</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('services');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'services'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <Layers
                  className={`w-4 h-4 ${
                    effectiveTab === 'services'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Layanan</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('portfolio');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'portfolio'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <ImageIcon
                  className={`w-4 h-4 ${
                    effectiveTab === 'portfolio'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Gallery Portofolio</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('reviews');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'reviews'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <MessageSquare
                  className={`w-4 h-4 ${
                    effectiveTab === 'reviews'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Ulasan Pelanggan</span>
              </button>

              {canManageSettings ? (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenuGroup((prev) => (prev === 'setting' ? null : 'setting'))
                    }
                      className={`group w-full flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors text-left ${
                      effectiveTab === 'settings' ||
                      effectiveTab === 'settings-homepage' ||
                      effectiveTab === 'settings-users' ||
                      effectiveTab === 'settings-templates' ||
                      effectiveTab === 'settings-profile'
                        ? 'bg-stone-100 text-stone-900 font-semibold'
                        : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Settings
                        className={`w-4 h-4 ${
                          effectiveTab === 'settings' ||
                          effectiveTab === 'settings-homepage' ||
                          effectiveTab === 'settings-users' ||
                          effectiveTab === 'settings-templates' ||
                          effectiveTab === 'settings-profile'
                            ? 'text-amber-700'
                            : 'text-stone-400 group-hover:text-stone-700'
                        }`}
                      />
                      <span>Setting</span>
                    </div>
                    {settingDropdownOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-stone-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                    )}
                  </button>

                  <div
                    className={`grid transition-all duration-300 ease-in-out ${
                      settingDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden ml-4 pl-3 border-l-2 border-stone-200 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-profile');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                          effectiveTab === 'settings-profile'
                            ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                            : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                        }`}
                      >
                        <Building2
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-profile'
                              ? 'text-stone-900'
                              : 'text-stone-400 group-hover:text-stone-700'
                          }`}
                        />
                        <span>Profil &amp; Alamat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-homepage');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                          effectiveTab === 'settings-homepage'
                            ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                            : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                        }`}
                      >
                        <LayoutTemplate
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-homepage'
                              ? 'text-stone-900'
                              : 'text-stone-400 group-hover:text-stone-700'
                          }`}
                        />
                        <span>Homepage</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-users');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                          effectiveTab === 'settings-users'
                            ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                            : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                        }`}
                      >
                        <Users
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-users'
                              ? 'text-stone-900'
                              : 'text-stone-400 group-hover:text-stone-700'
                          }`}
                        />
                        <span>Manajemen Akun &amp; Role</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-templates');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                          effectiveTab === 'settings-templates'
                            ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                            : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                        }`}
                      >
                        <MessageCircle
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-templates'
                              ? 'text-stone-900'
                              : 'text-stone-400 group-hover:text-stone-700'
                          }`}
                        />
                        <span>Template Pesan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                          effectiveTab === 'settings'
                            ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                            : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                        }`}
                      >
                        <Database
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings'
                              ? 'text-stone-900'
                              : 'text-stone-400 group-hover:text-stone-700'
                          }`}
                        />
                        <span>Integrasi &amp; Keamanan</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('account-security');
                    setOpenMenuGroup(null);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                    effectiveTab === 'account-security'
                      ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                  }`}
                >
                  <KeyRound
                    className={`w-4 h-4 ${
                      effectiveTab === 'account-security'
                        ? 'text-stone-900'
                        : 'text-stone-400 group-hover:text-stone-700'
                    }`}
                  />
                  <span>Keamanan Akun</span>
                </button>
              )}
            </>
          )}

          {isClientRole && (
            <>
              <button
                onClick={() => {
                  setActiveTab('client-services');
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'client-services'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <Layers
                  className={`w-4 h-4 ${
                    effectiveTab === 'client-services'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Pilih Layanan</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('client-bookings');
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'client-bookings'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <CalendarCheck2
                  className={`w-4 h-4 ${
                    effectiveTab === 'client-bookings'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Pesanan Saya</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('client-reviews');
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'client-reviews'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <Star
                  className={`w-4 h-4 ${
                    effectiveTab === 'client-reviews'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Ulasan Saya</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('account-security');
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  effectiveTab === 'account-security'
                    ? 'bg-amber-50/90 text-amber-950 font-semibold border-l-2 border-amber-600'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                }`}
              >
                <KeyRound
                  className={`w-4 h-4 ${
                    effectiveTab === 'account-security'
                      ? 'text-stone-900'
                      : 'text-stone-400 group-hover:text-stone-700'
                  }`}
                />
                <span>Akun &amp; Password</span>
              </button>
            </>
          )}
        </nav>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 flex flex-col min-w-0 h-screen bg-gradient-to-br from-[#FAF8F5] via-[#F8F6F0] to-[#F4EFEA] overflow-hidden">
        {/* Top Bar inside admin */}
        <header className="sticky top-0 z-20 bg-white border-b border-stone-200 px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 shrink-0 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-2 text-stone-800 hover:text-stone-950 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg transition-colors shrink-0"
              aria-label="Buka Menu Navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="relative pl-3">
              <button
                type="button"
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="flex items-center gap-2.5 text-xs text-stone-800 hover:text-stone-950 p-1.5 rounded-lg hover:bg-stone-100 transition-colors"
                aria-expanded={profileDropdownOpen}
                aria-label="Menu Profil Pengguna"
              >
                <div className="w-7 h-7 rounded-full bg-stone-900 text-stone-900 flex items-center justify-center overflow-hidden">
                  {currentUser.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserCheck className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="leading-tight text-left hidden sm:block">
                  <span className="font-medium text-stone-800 block">{currentUser.name}</span>
                  <span className="text-[10px] text-stone-500 block">{currentUser.role}</span>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-stone-500 transition-transform ${profileDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {profileDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileDropdownOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-lg border border-stone-200 py-1.5 z-40 text-xs">
                    <div className="px-3 py-2 border-b border-stone-100 sm:hidden">
                      <p className="font-medium text-stone-900">{currentUser.name}</p>
                      <p className="text-[10px] text-stone-500">{currentUser.role}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        setActiveTab('account-security');
                        setOpenMenuGroup(null);
                      }}
                      className="w-full text-left px-3.5 py-2 text-stone-700 hover:bg-stone-100 flex items-center gap-2 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-stone-500" />
                      <span>Profil</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        handleLogout();
                      }}
                      className="w-full text-left px-3.5 py-2 text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors font-medium border-t border-stone-100 mt-1 pt-2"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-500" />
                      <span>Keluar</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* TAB CONTENT (flex-1 overflow-y-auto min-h-0) */}
        <div className="p-4 sm:p-6 lg:p-8 flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {/* Breadcrumb inside page area */}
              <nav
                aria-label="Breadcrumb"
                className="mb-4 flex items-center gap-2 text-xs text-stone-600 font-medium truncate"
              >
                <span className="truncate">{profile.atelierName}</span>
                <span aria-hidden="true" className="text-stone-400">/</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab(isClientRole ? 'client-services' : 'overview');
                    setOpenMenuGroup(null);
                  }}
                  className="hover:text-stone-950 transition-colors"
                >
                  {isClientRole ? 'Portal Client' : 'Dashboard'}
                </button>
                <span aria-hidden="true" className="text-stone-400">/</span>
                <span className="text-stone-900 font-bold tracking-wide truncate">
                  {effectiveTab === 'overview'
                    ? 'Dashboard'
                    : effectiveTab === 'settings-profile'
                    ? 'Setting · Profil & Alamat'
                    : effectiveTab === 'settings-homepage'
                    ? 'Setting · Homepage'
                    : effectiveTab === 'settings-users'
                    ? 'Setting · Manajemen Akun'
                    : effectiveTab === 'settings-templates'
                    ? 'Setting · Template Pesan'
                    : effectiveTab === 'settings'
                    ? 'Setting · Integrasi & Keamanan'
                    : effectiveTab === 'sales-new'
                    ? 'Penjualan · Sales Order (SO)'
                    : effectiveTab === 'bookings'
                    ? 'Penjualan · Booking List (BL)'
                    : effectiveTab === 'invoices'
                    ? 'Penjualan · Invoice (IN)'
                    : effectiveTab === 'promotions'
                    ? 'Penjualan · Promosi'
                    : effectiveTab === 'payment-bills'
                    ? 'Pembayaran · List Tagihan'
                    : effectiveTab === 'payment-receive'
                    ? 'Pembayaran · Terima Pembayaran'
                    : effectiveTab === 'payment-cashbank'
                    ? 'Pembayaran · Kas / Bank'
                    : effectiveTab === 'payment-reports'
                    ? 'Pembayaran · Laporan'
                    : effectiveTab === 'schedule'
                    ? 'Kalender & Ketersediaan'
                    : effectiveTab === 'packages'
                    ? 'Paket & Harga · Daftar Harga'
                    : effectiveTab === 'package-categories'
                    ? 'Paket & Harga · Kategori'
                    : effectiveTab === 'package-event-types'
                    ? 'Paket & Harga · Jenis Acara'
                    : effectiveTab === 'services'
                    ? 'Layanan'
                    : effectiveTab === 'portfolio'
                    ? 'Gallery Portofolio'
                    : effectiveTab === 'reviews'
                    ? 'Ulasan Pelanggan'
                    : effectiveTab === 'account-security'
                    ? 'Profil'
                    : effectiveTab === 'client-services'
                    ? 'Pilih Layanan & Booking'
                    : effectiveTab === 'client-bookings'
                    ? 'Pesanan Saya'
                    : effectiveTab === 'client-reviews'
                    ? 'Ulasan Saya'
                    : effectiveTab}
                </span>
              </nav>

              {/* TAB: PENJUALAN BARU (SALES ORDER / SO) */}
              {effectiveTab === 'sales-new' && (() => {
                const activeSOs = bookings.filter((b) => b.status !== 'cancelled');
                const salesTotals = activeSOs.reduce(
                  (acc, b) => {
                    const br = getBookingCategoryBreakdown(b);
                    acc.decorTotal += br.decorAmount;
                    acc.makeupTotal += br.makeupAmount;
                    if (br.category === 'decor') acc.decorCount += 1;
                    else if (br.category === 'makeup') acc.makeupCount += 1;
                    else acc.bothCount += 1;
                    return acc;
                  },
                  { decorTotal: 0, makeupTotal: 0, decorCount: 0, makeupCount: 0, bothCount: 0 }
                );

                const soList = bookings.filter((b) => {
                  const cat = resolveBookingCategory(b);
                  if (salesCategoryFilter !== 'all' && cat !== salesCategoryFilter) {
                    return false;
                  }
                  const q = soSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    (b.soCode || b.bookingCode).toLowerCase().includes(q) ||
                    (b.clientCode || '').toLowerCase().includes(q) ||
                    b.clientName.toLowerCase().includes(q) ||
                    (b.partnerName || '').toLowerCase().includes(q) ||
                    (b.decorEventType || '').toLowerCase().includes(q) ||
                    (b.socialMediaHandle || '').toLowerCase().includes(q) ||
                    b.serviceName.toLowerCase().includes(q)
                  );
                });

                return (
                  <div className="space-y-4">
                    <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h3 className="font-serif text-lg font-normal text-stone-900">
                          Daftar Penjualan Baru (Sales Order)
                        </h3>
                        <p className="text-xs text-stone-600 mt-0.5">
                          Pencatatan formulir booking Decor &amp; Makeup. Klik Detail untuk meninjau rincian atau konfirmasi ke Booking List (BL).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPkgForDashboardBooking(null);
                          setIsBookingModalOpen(true);
                        }}
                        className="h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Buat Penjualan Baru</span>
                      </button>
                    </div>

                    {/* 2-Category Sales Summary Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
                        <span className="text-xs text-stone-700 font-semibold">Penjualan Kategori Decor</span>
                        <p className="financial-amount text-2xl font-semibold text-stone-900 mt-1 tabular-nums">
                          {formatRupiah(salesTotals.decorTotal)}
                        </p>
                        <p className="text-xs text-stone-600 mt-1">
                          {salesTotals.decorCount} Decor · {salesTotals.bothCount} Decor &amp; Makeup
                        </p>
                      </div>
                      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
                        <span className="text-xs text-stone-700 font-semibold">Penjualan Kategori Makeup</span>
                        <p className="financial-amount text-2xl font-semibold text-stone-900 mt-1 tabular-nums">
                          {formatRupiah(salesTotals.makeupTotal)}
                        </p>
                        <p className="text-xs text-stone-600 mt-1">
                          {salesTotals.makeupCount} Makeup · {salesTotals.bothCount} Decor &amp; Makeup
                        </p>
                      </div>
                      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
                        <span className="text-xs text-stone-700 font-semibold">Total Nilai Sales Order</span>
                        <p className="financial-amount text-2xl font-semibold text-emerald-800 mt-1 tabular-nums">
                          {formatRupiah(salesTotals.decorTotal + salesTotals.makeupTotal)}
                        </p>
                        <p className="text-xs text-stone-600 mt-1">
                          {activeSOs.length} pesanan aktif tercatat
                        </p>
                      </div>
                    </div>

                    {/* Search & 2-Category Filter */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-stone-200">
                      <div className="flex items-center gap-2 flex-1 max-w-md">
                        <Search className="w-4 h-4 text-stone-400 shrink-0" />
                        <input
                          type="text"
                          placeholder="Cari SO, Client, Pasangan, Dekorasi, Sosmed..."
                          value={soSearch}
                          onChange={(e) => setSoSearch(e.target.value)}
                          className="w-full text-xs bg-transparent focus:outline-none text-stone-800"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                        {(
                          [
                            { id: 'all', label: 'Semua Kategori' },
                            { id: 'decor', label: 'Decor' },
                            { id: 'makeup', label: 'Makeup' },
                            { id: 'both', label: 'Decor & Makeup' },
                          ] as const
                        ).map((catOpt) => (
                          <button
                            key={catOpt.id}
                            type="button"
                            onClick={() => setSalesCategoryFilter(catOpt.id)}
                            className={`px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                              salesCategoryFilter === catOpt.id
                                ? 'bg-stone-900 text-white font-medium'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            {catOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] text-stone-800">
                          <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                            <tr>
                              <th className="p-3.5 w-12">No</th>
                              <th className="p-3.5">Kode Client</th>
                              <th className="p-3.5">Kode SO</th>
                              <th className="p-3.5">Kategori</th>
                              <th className="p-3.5">Tanggal Acara</th>
                              <th className="p-3.5">Nama &amp; Detail</th>
                              <th className="p-3.5 text-right">Nilai</th>
                              <th className="p-3.5">Status</th>
                              <th className="p-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200/80">
                            {soList.map((b, idx) => {
                              const cat = resolveBookingCategory(b);
                              const extraMakeup = b.additionalMakeupCount ?? 0;
                              return (
                                <tr key={b.id} className="hover:bg-stone-50/70 transition-colors">
                                  <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                                  <td className="p-3.5 font-mono font-medium text-stone-800 tabular-nums">
                                    {b.clientCode || '-'}
                                  </td>
                                  <td className="p-3.5 font-mono font-semibold text-stone-900 tabular-nums">
                                    {b.soCode || b.bookingCode}
                                  </td>
                                  <td className="p-3.5 font-medium text-stone-800 whitespace-nowrap">
                                    {getBookingCategoryLabel(cat)}
                                  </td>
                                  <td className="p-3.5 tabular-nums">
                                    <span className="font-medium text-stone-800 block">
                                      {formatIndonesianDate(b.eventDate)}
                                    </span>
                                    <span className="text-[11px] text-stone-500">
                                      {b.akadTime ? `Akad ${b.akadTime} WIB` : `Mulai ${b.eventTime} WIB`}
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    <span className="font-semibold text-stone-900 block">
                                      {b.clientName}
                                      {b.partnerName ? ` & ${b.partnerName}` : ''}
                                    </span>
                                    <span className="text-[11px] text-stone-500 block">
                                      {b.serviceName}
                                      {b.decorEventType
                                        ? ` · ${b.decorEventType}${b.decorWidthMeters ? ` ${b.decorWidthMeters}m` : ''}`
                                        : ''}
                                      {extraMakeup > 0 ? ` · +${extraMakeup} makeup` : ''}
                                    </span>
                                  </td>
                                  <td className="p-3.5 text-right font-semibold text-stone-900 tabular-nums whitespace-nowrap">
                                    {formatRupiah(b.totalPrice)}
                                  </td>
                                  <td className="p-3.5">
                                    {b.blCode ? (
                                      <span className="text-xs font-medium text-emerald-800">
                                        Terkonfirmasi ({b.blCode})
                                      </span>
                                    ) : (
                                      <span className="text-xs font-medium text-amber-700">
                                        Menunggu Konfirmasi
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-3.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedSalesOrderDetail(b)}
                                      className="p-2 text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg transition-colors inline-flex items-center gap-1.5"
                                      title="Lihat Detail Sales Order"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Detail</span>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                            {soList.length === 0 && (
                              <tr>
                                <td colSpan={9} className="p-8 text-center text-stone-500">
                                  Tidak ada data Sales Order untuk filter kategori/pencarian ini.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB: INVOICES & PRINT FAKTUR (IN) */}
              {effectiveTab === 'invoices' && (() => {
                const invoiceList = bookings.filter((b) => {
                  if (!b.inCode) return false;
                  const cat = resolveBookingCategory(b);
                  if (salesCategoryFilter !== 'all' && cat !== salesCategoryFilter) {
                    return false;
                  }
                  const q = invoiceSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    b.inCode.toLowerCase().includes(q) ||
                    (b.clientCode || '').toLowerCase().includes(q) ||
                    b.clientName.toLowerCase().includes(q) ||
                    (b.partnerName || '').toLowerCase().includes(q) ||
                    (b.blCode || '').toLowerCase().includes(q)
                  );
                });
                const uninvoicedConfirmedBookings = bookings.filter(
                  (b) => Boolean(b.blCode) && !b.inCode && b.status !== 'cancelled'
                );

                return (
                  <div className="space-y-4">
                    <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h3 className="font-serif text-lg font-normal text-stone-900">
                          Invoice &amp; Cetak Faktur (IN)
                        </h3>
                        <p className="text-xs text-stone-600 mt-0.5">
                          Daftar invoice resmi yang terbit dari Booking List terkonfirmasi. Klik ikon Print untuk mencetak faktur.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCreateInvoiceModalOpen(true)}
                        className="h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          Buat Invoice Baru
                          {uninvoicedConfirmedBookings.length > 0 ? ` (${uninvoicedConfirmedBookings.length})` : ''}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-stone-200">
                      <div className="flex items-center gap-2 flex-1 max-w-md">
                        <Search className="w-4 h-4 text-stone-400 shrink-0" />
                        <input
                          type="text"
                          placeholder="Cari Kode Client, Kode IN, atau Nama Client..."
                          value={invoiceSearch}
                          onChange={(e) => setInvoiceSearch(e.target.value)}
                          className="w-full text-xs bg-transparent focus:outline-none text-stone-800"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                        {(
                          [
                            { id: 'all', label: 'Semua Kategori' },
                            { id: 'decor', label: 'Decor' },
                            { id: 'makeup', label: 'Makeup' },
                            { id: 'both', label: 'Decor & Makeup' },
                          ] as const
                        ).map((catOpt) => (
                          <button
                            key={catOpt.id}
                            type="button"
                            onClick={() => setSalesCategoryFilter(catOpt.id)}
                            className={`px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                              salesCategoryFilter === catOpt.id
                                ? 'bg-stone-900 text-white font-medium'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            {catOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] text-stone-800">
                          <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                            <tr>
                              <th className="p-3.5 w-12">No</th>
                              <th className="p-3.5">Kode Client</th>
                              <th className="p-3.5">Kode IN</th>
                              <th className="p-3.5">Kategori</th>
                              <th className="p-3.5">Tanggal</th>
                              <th className="p-3.5">Nama Client</th>
                              <th className="p-3.5">Status</th>
                              <th className="p-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200/80">
                            {invoiceList.map((b, idx) => (
                                <tr key={b.id} className="hover:bg-stone-50/70 transition-colors">
                                  <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                                  <td className="p-3.5 font-mono font-medium text-stone-800 tabular-nums">
                                    {b.clientCode || '-'}
                                  </td>
                                  <td className="p-3.5 font-mono font-semibold text-stone-900 tabular-nums">
                                    {b.inCode}
                                  </td>
                                  <td className="p-3.5 font-medium text-stone-800 whitespace-nowrap">
                                    {getBookingCategoryLabel(resolveBookingCategory(b))}
                                  </td>
                                  <td className="p-3.5 tabular-nums">
                                    {formatIndonesianDate(b.inCreatedAt || b.createdAt)}
                                  </td>
                                  <td className="p-3.5">
                                    <span className="font-semibold text-stone-900 block">
                                      {b.clientName}
                                      {b.partnerName ? ` & ${b.partnerName}` : ''}
                                    </span>
                                    <span className="text-[11px] text-stone-500 tabular-nums">
                                      {b.serviceName} · {formatRupiah(b.totalPrice)}
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    <span
                                      className={`text-xs font-medium ${
                                        b.status === 'cancelled'
                                          ? 'text-rose-700'
                                          : 'text-emerald-800'
                                      }`}
                                    >
                                      {b.status === 'cancelled'
                                        ? 'Dibatalkan'
                                        : b.status === 'completed'
                                        ? 'Acara Selesai'
                                        : 'Invoice Terbit'}
                                    </span>
                                  </td>
                                  <td className="p-3.5 text-right">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const overdue = computeBookingOverdueDays(b);
                                          const defaultKey: MessageTemplateKey =
                                            overdue >= 30
                                              ? 'overdue_30'
                                              : overdue >= 14
                                              ? 'overdue_14'
                                              : overdue >= 7
                                              ? 'overdue_7'
                                              : overdue >= 3
                                              ? 'overdue_3'
                                              : 'payment_received';
                                          setReminderModalBooking(b);
                                          setSelectedReminderType(defaultKey);
                                          setReminderDispatchStatus('');
                                        }}
                                        className="p-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-medium transition-colors inline-flex items-center gap-1"
                                        title="Kirim pesan tagihan / pembayaran 1-klik"
                                      >
                                        <Send className="w-3.5 h-3.5" />
                                        <span>Kirim</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedInvoiceBooking(b)}
                                        className="p-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium transition-colors inline-flex items-center gap-1.5"
                                        title="Print Faktur Invoice"
                                      >
                                        <Printer className="w-3.5 h-3.5" />
                                        <span>Print</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                            ))}
                            {invoiceList.length === 0 && (
                              <tr>
                                <td colSpan={8} className="p-8 text-center text-stone-500">
                                  Belum ada Invoice yang diterbitkan untuk filter kategori/pencarian ini.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB: PROMOSI (PENJUALAN: KODE KUPON, DISKON KATEGORI, DISKON PRODUK) */}
              {effectiveTab === 'promotions' && (
                <PromotionsPanel
                  promotions={promotions}
                  packages={packages}
                  onSavePromotions={onSavePromotions || ((next) => store.savePromotions(next))}
                />
              )}

              {/* TAB: PEMBAYARAN (LIST TAGIHAN, TERIMA PEMBAYARAN, KAS / BANK, LAPORAN) */}
              {(effectiveTab === 'payment-bills' ||
                effectiveTab === 'payment-receive' ||
                effectiveTab === 'payment-cashbank' ||
                effectiveTab === 'payment-reports') && (
                <PaymentPanel
                  mode={
                    effectiveTab === 'payment-bills'
                      ? 'bills'
                      : effectiveTab === 'payment-receive'
                      ? 'receive'
                      : effectiveTab === 'payment-cashbank'
                      ? 'cashbank'
                      : 'reports'
                  }
                  bookings={bookings}
                  cashAccounts={cashAccounts}
                  paymentTransactions={paymentTransactions}
                  profile={profile}
                  onSwitchToBills={() => setActiveTab('payment-bills')}
                  onUpdateBooking={(updated) => {
                    if (onUpdateBooking) {
                      onUpdateBooking(updated);
                    } else {
                      onUpdateBookingStatus(updated.id, updated.status);
                    }
                  }}
                  onAddCashAccount={(acc) => onAddCashAccount && onAddCashAccount(acc)}
                  onDeleteCashAccount={(id) => onDeleteCashAccount && onDeleteCashAccount(id)}
                  onAddPaymentTransaction={(tx) => {
                    onAddPaymentTransaction && onAddPaymentTransaction(tx);
                    if (
                      tx.direction === 'in' &&
                      tx.bookingId &&
                      authToken &&
                      envDiagnostics?.hasFonnteToken
                    ) {
                      const target = bookings.find((b) => b.id === tx.bookingId);
                      if (target) {
                        const updatedSnapshot: Booking = {
                          ...target,
                          dpPaid: target.dpPaid + tx.amount,
                        };
                        const payTpl = getEffectiveTemplateForBooking(
                          'payment_received',
                          settings,
                          updatedSnapshot,
                          profile,
                          { lastPaidAmount: tx.amount }
                        );
                        if (payTpl.enabled) {
                          sendFonnteMessage(authToken, target.clientPhone, payTpl.rendered).then(
                            (res) => {
                              if (res.status) {
                                onAddReminderLog(target.id, {
                                  id: `log-${Date.now()}`,
                                  timestamp: new Date().toISOString(),
                                  type: 'payment_received',
                                  channel: 'fonnte_api',
                                  recipientPhone: target.clientPhone,
                                  recipientName: target.clientName,
                                  status: 'delivered',
                                  snippet: `Notifikasi pembayaran (${tx.receiptCode}) terkirim otomatis via Fonnte`,
                                });
                              }
                            }
                          );
                        }
                      }
                    }
                  }}
                  onDeletePaymentTransaction={(id) =>
                    onDeletePaymentTransaction && onDeletePaymentTransaction(id)
                  }
                  onOpenInvoice={(b) => setSelectedInvoiceBooking(b)}
                  onViewReceipt={(url) => setViewingReceiptUrl(url)}
                />
              )}

              {/* TAB 1: OVERVIEW */}
              {effectiveTab === 'overview' && (
                <div className="space-y-6">
                  {/* Stats Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs">
                      <span className="text-xs text-stone-700 font-semibold">Total Nilai Pesanan</span>
                      <p className="financial-amount text-2xl font-semibold text-stone-900 mt-1 tabular-nums">
                        {formatRupiah(totalRevenue)}
                      </p>
                      <p className="text-xs text-stone-600 mt-1">Dari {bookings.length} jadwal terdaftar</p>
                    </div>

                    <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs">
                      <span className="text-xs text-stone-700 font-semibold">Uang Muka (DP) Terkumpul</span>
                      <p className="financial-amount text-2xl font-semibold text-emerald-800 mt-1 tabular-nums">
                        {formatRupiah(totalDpCollected)}
                      </p>
                      <p className="text-xs text-stone-600 mt-1">Status pembayaran verified</p>
                    </div>

                    <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs">
                      <span className="text-xs text-stone-700 font-semibold">Pesanan Terkonfirmasi</span>
                      <p className="financial-amount text-2xl font-semibold text-stone-900 mt-1 tabular-nums">
                        {confirmedBookings.length}
                      </p>
                      <p className="text-xs text-stone-600 mt-1">Siap dikirimi reminder H-3</p>
                    </div>

                    <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs">
                      <span className="text-xs text-stone-700 font-semibold">Menunggu Verifikasi DP</span>
                      <p className="financial-amount text-2xl font-semibold text-amber-700 mt-1 tabular-nums">
                        {pendingBookings.length}
                      </p>
                      <p className="text-xs text-stone-600 mt-1">Perlu konfirmasi WhatsApp</p>
                    </div>
                  </div>

                  {/* Fonnte Integration Gateway Banner */}
                  <div className="bg-white p-5 rounded-xl border border-stone-200/90 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-lg shrink-0">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-stone-900 uppercase tracking-wider">
                          Gateway Notifikasi WhatsApp Fonnte
                        </h4>
                        <p className="text-xs text-stone-600 mt-0.5">
                          {envDiagnostics?.hasFonnteToken
                            ? 'Fonnte Server Gateway aktif. Notifikasi konfirmasi dan pengingat H-3, H-1, Hari-H dikirim aman langsung dari server.'
                            : 'Gunakan tombol "WhatsApp Langsung" di tiap pesanan, atau atur FONNTE_API_TOKEN di Secrets server agar pengiriman berjalan otomatis & aman.'}
                        </p>
                      </div>
                    </div>
                    {canManageSettings && (
                      <button
                        onClick={() => setActiveTab('settings')}
                        className="px-4 py-2 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors whitespace-nowrap self-start md:self-auto"
                      >
                        Konfigurasi Fonnte &rarr;
                      </button>
                    )}
                  </div>

                  {/* Upcoming Bookings table */}
                  <div className="bg-white rounded-xl border border-stone-200/90 shadow-xs overflow-hidden">
                    <div className="p-4 border-b border-stone-200 flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
                        Agenda Acara Terdekat
                      </h4>
                      <button
                        onClick={() => setActiveTab('bookings')}
                        className="text-xs text-stone-600 hover:text-stone-950 font-medium"
                      >
                        Lihat Semua Pesanan &rarr;
                      </button>
                    </div>
                    <div className="divide-y divide-stone-100 text-xs">
                      {bookings.slice(0, 4).map((b) => (
                        <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-stone-900">{b.clientName}</span>
                              <span className="font-mono text-[11px] text-stone-400">#{b.bookingCode}</span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-medium capitalize ${
                                  b.status === 'confirmed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : b.status === 'pending'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-stone-100 text-stone-700'
                                }`}
                              >
                                {b.status}
                              </span>
                            </div>
                            <p className="text-stone-600 mt-1">
                              {b.serviceName} · {formatIndonesianDate(b.eventDate)} ({b.eventTime} WIB)
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setReminderModalBooking(b);
                                setSelectedReminderType('reminder_h3');
                                setReminderDispatchStatus('');
                              }}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium transition-colors flex items-center gap-1"
                            >
                              <Send className="w-3 h-3" />
                              <span>Kirim Pengingat</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: BOOKING LIST (BL) */}
              {effectiveTab === 'bookings' && (() => {
                const bookingListRows = filteredBookings.filter((b) => Boolean(b.blCode));
                return (
                  <div className="space-y-4">
                    {/* Filters & Search */}
                    <div className="flex flex-col gap-3 bg-white p-4 rounded-xl border border-stone-200">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2 flex-1 max-w-sm">
                          <Search className="w-4 h-4 text-stone-400" />
                          <input
                            type="text"
                            placeholder="Cari BL, Client, Pasangan, Dekorasi..."
                            value={bookingSearch}
                            onChange={(e) => setBookingSearch(e.target.value)}
                            className="w-full text-xs bg-transparent focus:outline-none text-stone-800"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 overflow-x-auto text-xs">
                          {(
                            [
                              { id: 'all', label: 'Semua Kategori' },
                              { id: 'decor', label: 'Decor' },
                              { id: 'makeup', label: 'Makeup' },
                              { id: 'both', label: 'Decor & Makeup' },
                            ] as const
                          ).map((catOpt) => (
                            <button
                              key={catOpt.id}
                              type="button"
                              onClick={() => setSalesCategoryFilter(catOpt.id)}
                              className={`px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 ${
                                salesCategoryFilter === catOpt.id
                                  ? 'bg-stone-900 text-white font-medium'
                                  : 'text-stone-600 hover:bg-stone-100'
                              }`}
                            >
                              {catOpt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto text-xs pt-2 border-t border-stone-100">
                        {['all', 'confirmed', 'reminder_sent', 'completed', 'cancelled'].map((st) => (
                          <button
                            key={st}
                            onClick={() => setBookingFilterStatus(st)}
                            className={`px-3 py-1.5 rounded-lg capitalize whitespace-nowrap ${
                              bookingFilterStatus === st
                                ? 'bg-stone-900 text-white font-medium'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            {st === 'all' ? 'Semua Status' : st === 'confirmed' ? 'Terkonfirmasi' : st === 'reminder_sent' ? 'Reminder' : st === 'completed' ? 'Selesai' : 'Dibatalkan'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Booking List Table: No | Kode Client | Kode BL | Kategori | Tanggal | Nama Client | Status | Aksi */}
                    <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] text-stone-800">
                          <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                            <tr>
                              <th className="p-3.5 w-12">No</th>
                              <th className="p-3.5">Kode Client</th>
                              <th className="p-3.5">Kode BL</th>
                              <th className="p-3.5">Kategori</th>
                              <th className="p-3.5">Tanggal</th>
                              <th className="p-3.5">Nama Client</th>
                              <th className="p-3.5">Status</th>
                              <th className="p-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200/80">
                            {bookingListRows.map((b, idx) => {
                              const extraMakeup = b.additionalMakeupCount ?? 0;
                              return (
                                <tr key={b.id} className="hover:bg-stone-50/70 transition-colors">
                                  <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                                  <td className="p-3.5 font-mono font-medium text-stone-800 tabular-nums">
                                    {b.clientCode || '-'}
                                  </td>
                                  <td className="p-3.5 font-mono font-semibold text-stone-900 tabular-nums">
                                    {b.blCode}
                                  </td>
                                  <td className="p-3.5 font-medium text-stone-800 whitespace-nowrap">
                                    {getBookingCategoryLabel(resolveBookingCategory(b))}
                                  </td>
                                  <td className="p-3.5 tabular-nums">
                                    <span className="font-medium text-stone-800 block">
                                      {formatIndonesianDate(b.eventDate)}
                                    </span>
                                    <span className="text-[11px] text-stone-500">
                                      {b.akadTime ? `Akad ${b.akadTime} WIB · ` : ''}
                                      Mulai {b.eventTime} WIB
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    <span className="font-semibold text-stone-900 block">
                                      {b.clientName}
                                      {b.partnerName ? ` & ${b.partnerName}` : ''}
                                    </span>
                                    <span className="text-[11px] text-stone-500">
                                      {b.serviceName}
                                      {b.decorEventType
                                        ? ` · ${b.decorEventType}${b.decorWidthMeters ? ` ${b.decorWidthMeters}m` : ''}`
                                        : ''}
                                      {extraMakeup > 0 ? ` · +${extraMakeup} makeup` : ''}
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    {b.inCode ? (
                                      <span className="text-xs font-medium text-emerald-800 block">
                                        Terkonfirmasi ({b.inCode})
                                      </span>
                                    ) : (
                                      <span className="text-xs font-medium text-stone-700 block">
                                        {b.status === 'completed'
                                          ? 'Acara Selesai'
                                          : b.status === 'cancelled'
                                          ? 'Dibatalkan'
                                          : 'Terkonfirmasi (Siap Invoice)'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-3.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedBookingListDetail(b)}
                                      className="p-2 text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg transition-colors inline-flex items-center gap-1.5"
                                      title="Lihat Detail Booking List"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Detail</span>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                            {bookingListRows.length === 0 && (
                              <tr>
                                <td colSpan={8} className="p-8 text-center text-stone-500">
                                  Belum ada Booking List terkonfirmasi untuk filter ini.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB 3: KALENDER & KETERSEDIAAN */}
              {effectiveTab === 'schedule' && (() => {
                const toDateKey = (year: number, monthIndex: number, day: number) =>
                  `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

                const now = new Date();
                const todayKey = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
                const calYear = calendarMonth.getFullYear();
                const calMonth = calendarMonth.getMonth();
                const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
                const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

                const monthNames = [
                  'Januari',
                  'Februari',
                  'Maret',
                  'April',
                  'Mei',
                  'Juni',
                  'Juli',
                  'Agustus',
                  'September',
                  'Oktober',
                  'November',
                  'Desember',
                ];
                const weekDays = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

                // Jadwal terkonfirmasi dari menu Penjualan (Booking List / BL yang aktif)
                const confirmedSchedules = bookings
                  .filter(
                    (b) =>
                      (Boolean(b.blCode) ||
                        b.status === 'confirmed' ||
                        b.status === 'reminder_sent' ||
                        b.status === 'completed') &&
                      b.status !== 'cancelled'
                  )
                  .sort((a, b) => {
                    const dateCmp = a.eventDate.localeCompare(b.eventDate);
                    if (dateCmp !== 0) return dateCmp;
                    return a.eventTime.localeCompare(b.eventTime);
                  });

                const schedulesByDate = confirmedSchedules.reduce<Record<string, Booking[]>>(
                  (acc, item) => {
                    if (!acc[item.eventDate]) acc[item.eventDate] = [];
                    acc[item.eventDate].push(item);
                    return acc;
                  },
                  {}
                );

                const blockByDate = schedule.reduce<Record<string, ScheduleBlock>>((acc, blk) => {
                  acc[blk.date] = blk;
                  return acc;
                }, {});

                const currentMonthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
                const confirmedInMonthCount = confirmedSchedules.filter((b) =>
                  b.eventDate.startsWith(currentMonthPrefix)
                ).length;

                const selectedDayBookings = schedulesByDate[selectedCalendarDate] || [];
                const selectedDayBlock = blockByDate[selectedCalendarDate];

                const calendarCells: Array<number | null> = [];
                for (let i = 0; i < firstDayOfWeek; i++) {
                  calendarCells.push(null);
                }
                for (let d = 1; d <= daysInMonth; d++) {
                  calendarCells.push(d);
                }
                while (calendarCells.length % 7 !== 0) {
                  calendarCells.push(null);
                }

                return (
                  <div className="space-y-6">
                    {/* Summary KPI Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
                        <span className="text-xs text-stone-700 font-semibold">
                          Jadwal Terkonfirmasi (Penjualan)
                        </span>
                        <p className="financial-amount text-2xl font-semibold text-stone-900 mt-1 tabular-nums">
                          {confirmedSchedules.length}
                        </p>
                        <p className="text-xs text-stone-600 mt-1">
                          {confirmedInMonthCount} acara pada {monthNames[calMonth]} {calYear}
                        </p>
                      </div>

                      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
                        <span className="text-xs text-stone-700 font-semibold">
                          Sudah Terbit Invoice (IN)
                        </span>
                        <p className="financial-amount text-2xl font-semibold text-emerald-800 mt-1 tabular-nums">
                          {confirmedSchedules.filter((b) => Boolean(b.inCode)).length}
                        </p>
                        <p className="text-xs text-stone-600 mt-1">
                          Terkunci &amp; siap hari-H
                        </p>
                      </div>

                      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
                        <span className="text-xs text-stone-700 font-semibold">
                          Tanggal Diblokir Studio
                        </span>
                        <p className="financial-amount text-2xl font-semibold text-rose-700 mt-1 tabular-nums">
                          {schedule.length}
                        </p>
                        <p className="text-xs text-stone-600 mt-1">
                          Otomatis tertutup untuk booking publik
                        </p>
                      </div>
                    </div>

                    {/* Interactive Calendar + Selected Day Inspector */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      {/* Left: Monthly Calendar Grid */}
                      <div className="lg:col-span-8 bg-white rounded-xl border border-stone-200 shadow-xs overflow-hidden">
                        <div className="p-4 sm:p-5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="font-serif text-lg sm:text-xl font-normal text-stone-900">
                              {monthNames[calMonth]} {calYear}
                            </h3>
                            <p className="text-xs text-stone-600 mt-0.5">
                              Menampilkan jadwal acara yang sudah terkonfirmasi dari menu Penjualan (Booking List).
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                setCalendarMonth(new Date(calYear, calMonth - 1, 1))
                              }
                              className="p-2 border border-stone-200 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition-colors"
                              aria-label="Bulan sebelumnya"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                                setSelectedCalendarDate(todayKey);
                              }}
                              className="px-3 py-1.5 border border-stone-200 rounded-lg text-stone-700 hover:text-stone-950 hover:bg-stone-50 font-medium transition-colors"
                            >
                              Hari Ini
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCalendarMonth(new Date(calYear, calMonth + 1, 1))
                              }
                              className="p-2 border border-stone-200 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition-colors"
                              aria-label="Bulan berikutnya"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="p-3 sm:p-4">
                          {/* Weekday Headings */}
                          <div className="grid grid-cols-7 gap-1.5 mb-2">
                            {weekDays.map((dayName) => (
                              <div
                                key={dayName}
                                className="text-center text-[10px] font-semibold uppercase tracking-wider text-stone-400 py-1"
                              >
                                {dayName}
                              </div>
                            ))}
                          </div>

                          {/* Day Cells */}
                          <div className="grid grid-cols-7 gap-1.5">
                            {calendarCells.map((dayNum, index) => {
                              if (!dayNum) {
                                return (
                                  <div
                                    key={`empty-${index}`}
                                    className="min-h-[76px] sm:min-h-[92px] rounded-lg bg-stone-50/40 border border-stone-100"
                                  />
                                );
                              }

                              const dateKey = toDateKey(calYear, calMonth, dayNum);
                              const dayBookings = schedulesByDate[dateKey] || [];
                              const dayBlock = blockByDate[dateKey];
                              const isSelected = selectedCalendarDate === dateKey;
                              const isToday = todayKey === dateKey;

                              return (
                                <button
                                  key={dateKey}
                                  type="button"
                                  onClick={() => setSelectedCalendarDate(dateKey)}
                                  className={`min-h-[76px] sm:min-h-[92px] p-1.5 sm:p-2 rounded-lg border text-left flex flex-col justify-between transition-all ${
                                    isSelected
                                      ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900/20'
                                      : dayBlock
                                      ? 'border-rose-200 bg-rose-50/40 hover:border-rose-300'
                                      : dayBookings.length > 0
                                      ? 'border-emerald-200/80 bg-emerald-50/30 hover:border-emerald-300'
                                      : 'border-stone-200/80 bg-white hover:border-stone-300 hover:bg-stone-50/60'
                                  }`}
                                >
                                  <div className="flex items-center justify-between w-full gap-1">
                                    <span
                                      className={`text-xs tabular-nums font-semibold ${
                                        isToday
                                          ? 'w-5 h-5 rounded-full bg-stone-900 text-white inline-flex items-center justify-center text-[11px]'
                                          : 'text-stone-800'
                                      }`}
                                    >
                                      {dayNum}
                                    </span>

                                    {dayBookings.length > 0 && (
                                      <span className="text-[10px] font-semibold tabular-nums text-emerald-800 bg-emerald-100/80 px-1.5 py-0.5 rounded">
                                        {dayBookings.length}
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-1 space-y-1 w-full overflow-hidden">
                                    {dayBlock && (
                                      <div className="text-[10px] font-medium text-rose-700 bg-rose-100/70 px-1.5 py-0.5 rounded truncate">
                                        Diblokir
                                      </div>
                                    )}

                                    {dayBookings.slice(0, 2).map((b) => (
                                      <div
                                        key={b.id}
                                        className="text-[10px] leading-tight px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-950 truncate"
                                        title={`${b.eventTime} WIB · ${b.clientName} (${b.blCode || b.bookingCode})`}
                                      >
                                        <span className="font-mono font-semibold">{b.eventTime}</span>{' '}
                                        <span className="hidden sm:inline">{b.clientName}</span>
                                      </div>
                                    ))}

                                    {dayBookings.length > 2 && (
                                      <span className="block text-[9px] text-stone-500 font-medium pl-1">
                                        +{dayBookings.length - 2} lainnya
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Legend */}
                        <div className="px-4 py-3 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center gap-4 text-[11px] text-stone-600">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-200 border border-emerald-400 inline-block" />
                            <span>Jadwal Terkonfirmasi (Penjualan / BL)</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-rose-200 border border-rose-400 inline-block" />
                            <span>Tanggal Diblokir Studio</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-white border border-stone-900 inline-block" />
                            <span>Tanggal Dipilih</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Selected Date Detail & Block Form */}
                      <div className="lg:col-span-4 space-y-5">
                        {/* Selected Date Inspector */}
                        <div className="bg-white p-5 rounded-xl border border-stone-200/90 shadow-xs space-y-4">
                          <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                            <div>
                              <span className="text-[11px] uppercase tracking-wider font-bold text-stone-600 block">
                                Detail Tanggal Dipilih
                              </span>
                              <h4 className="font-serif text-lg font-normal text-stone-900 mt-0.5">
                                {formatIndonesianDate(selectedCalendarDate)}
                              </h4>
                            </div>

                            {!selectedDayBlock && (
                              <button
                                type="button"
                                onClick={() => setBlockDate(selectedCalendarDate)}
                                className="px-2.5 py-1 text-[11px] font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-md transition-colors whitespace-nowrap"
                              >
                                Blokir Tanggal
                              </button>
                            )}
                          </div>

                          {selectedDayBlock && (
                            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs flex items-start justify-between gap-2">
                              <div>
                                <span className="font-semibold text-rose-900 block">
                                  Tanggal Diblokir
                                </span>
                                <span className="text-rose-700 text-[11px]">
                                  {selectedDayBlock.reason}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveScheduleBlock(selectedDayBlock.date)}
                                className="text-[11px] font-medium text-rose-800 underline hover:no-underline shrink-0"
                              >
                                Buka Blokir
                              </button>
                            </div>
                          )}

                          {selectedDayBookings.length > 0 ? (
                            <div className="space-y-3">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 block">
                                Jadwal Terkonfirmasi ({selectedDayBookings.length})
                              </span>

                              {selectedDayBookings.map((b) => (
                                <div
                                  key={b.id}
                                  className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/70 space-y-2 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono font-semibold text-stone-900">
                                      {b.blCode || b.bookingCode}
                                    </span>
                                    <span className="text-[11px] font-medium text-emerald-800">
                                      {b.inCode ? `Invoice ${b.inCode}` : 'Terkonfirmasi'}
                                    </span>
                                  </div>

                                  <div>
                                    <p className="font-semibold text-stone-900">{b.clientName}</p>
                                    <p className="text-[11px] text-stone-600">{b.serviceName}</p>
                                  </div>

                                  <div className="text-[11px] text-stone-500 space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <Clock className="w-3 h-3 text-stone-400 shrink-0" />
                                      <span>Mulai Rias {b.eventTime} WIB</span>
                                    </div>
                                    <div className="flex items-start gap-1.5">
                                      <MapPin className="w-3 h-3 text-stone-400 shrink-0 mt-0.5" />
                                      <span className="leading-snug">{b.eventLocation}</span>
                                    </div>
                                  </div>

                                  <div className="pt-2 border-t border-stone-200/70 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedBookingListDetail(b)}
                                      className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-md text-[11px] font-medium text-stone-800 inline-flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Detail BL</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedRundownBooking(b)}
                                      className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-md text-[11px] font-medium text-stone-800 inline-flex items-center gap-1"
                                    >
                                      <Clock className="w-3 h-3" />
                                      <span>Rundown</span>
                                    </button>
                                    {b.inCode && (
                                      <button
                                        type="button"
                                        onClick={() => setSelectedInvoiceBooking(b)}
                                        className="px-2.5 py-1 bg-stone-900 hover:bg-stone-800 text-white rounded-md text-[11px] font-medium inline-flex items-center gap-1"
                                      >
                                        <Printer className="w-3 h-3" />
                                        <span>Faktur</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            !selectedDayBlock && (
                              <div className="py-5 px-3 text-center rounded-xl bg-stone-50 border border-dashed border-stone-200 text-xs text-stone-500">
                                Tidak ada jadwal terkonfirmasi pada tanggal ini. Slot masih tersedia.
                              </div>
                            )
                          )}
                        </div>

                        {/* Add Block Form */}
                        <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs space-y-4">
                          <div>
                            <h3 className="font-serif text-lg font-normal text-stone-900">
                              Blokir Tanggal / Hari Libur Studio
                            </h3>
                            <p className="text-xs text-stone-600 leading-relaxed mt-0.5">
                              Tanggal yang diblokir tidak akan bisa dipilih oleh klien saat pemesanan.
                            </p>
                          </div>

                          <form onSubmit={handleAddBlock} className="space-y-3 text-xs">
                            <div>
                              <label className="block font-semibold text-stone-700 mb-1">
                                Pilih Tanggal *
                              </label>
                              <input
                                type="date"
                                required
                                min={todayKey}
                                value={blockDate}
                                onChange={(e) => setBlockDate(e.target.value)}
                                className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block font-semibold text-stone-700 mb-1">
                                Alasan Blokir / Keterangan *
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="Contoh: Full Booked Luar Kota / Libur Studio"
                                value={blockReason}
                                onChange={(e) => setBlockReason(e.target.value)}
                                className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                              />
                            </div>

                            <button
                              type="submit"
                              className="w-full py-2 bg-stone-900 text-white rounded-lg hover:bg-stone-800 font-medium transition-colors"
                            >
                              Simpan Blokir Tanggal
                            </button>
                          </form>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Section: Confirmed Schedules List + Active Block List */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      {/* Confirmed Schedules Table */}
                      <div className="lg:col-span-8 bg-white rounded-xl border border-stone-200 shadow-xs overflow-hidden">
                        <div className="p-4 border-b border-stone-200 flex items-center justify-between gap-3">
                          <div>
                            <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
                              Daftar Jadwal Terkonfirmasi dari Penjualan ({confirmedSchedules.length})
                            </h4>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              Klik tanggal acara untuk menyorot jadwal langsung di kalender atas.
                            </p>
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[13px] text-stone-800">
                            <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                              <tr>
                                <th className="p-3.5 w-10">No</th>
                                <th className="p-3.5">Tanggal &amp; Jam</th>
                                <th className="p-3.5">Kode BL / Client</th>
                                <th className="p-3.5">Klien &amp; Layanan</th>
                                <th className="p-3.5">Status</th>
                                <th className="p-3.5 text-right">Aksi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-200/80">
                              {confirmedSchedules.map((b, idx) => (
                                <tr
                                  key={b.id}
                                  className={`hover:bg-stone-50/70 transition-colors ${
                                    selectedCalendarDate === b.eventDate ? 'bg-stone-50' : ''
                                  }`}
                                >
                                  <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                                  <td className="p-3.5 tabular-nums">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const [y, m] = b.eventDate.split('-').map(Number);
                                        if (y && m) {
                                          setCalendarMonth(new Date(y, m - 1, 1));
                                        }
                                        setSelectedCalendarDate(b.eventDate);
                                      }}
                                      className="text-left hover:underline"
                                    >
                                      <span className="font-semibold text-stone-900 block">
                                        {formatIndonesianDate(b.eventDate)}
                                      </span>
                                      <span className="text-[11px] text-stone-500">
                                        {b.eventTime} WIB
                                      </span>
                                    </button>
                                  </td>
                                  <td className="p-3.5 font-mono tabular-nums">
                                    <span className="font-semibold text-stone-900 block">
                                      {b.blCode || b.bookingCode}
                                    </span>
                                    <span className="text-[11px] text-stone-500">
                                      {b.clientCode || '-'}
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    <span className="font-semibold text-stone-900 block">
                                      {b.clientName}
                                    </span>
                                    <span className="text-[11px] text-stone-500 block">
                                      {b.serviceName}
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    <span className="text-xs font-medium text-emerald-800 block">
                                      {b.status === 'completed'
                                        ? 'Acara Selesai'
                                        : b.inCode
                                        ? `Terkonfirmasi (${b.inCode})`
                                        : 'Terkonfirmasi'}
                                    </span>
                                  </td>
                                  <td className="p-3.5 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedBookingListDetail(b)}
                                      className="p-2 text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg transition-colors inline-flex items-center gap-1"
                                      title="Lihat Detail Jadwal"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Detail</span>
                                    </button>
                                  </td>
                                </tr>
                              ))}
                              {confirmedSchedules.length === 0 && (
                                <tr>
                                  <td colSpan={6} className="p-8 text-center text-stone-500">
                                    Belum ada jadwal terkonfirmasi dari menu Penjualan.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Active Block List */}
                      <div className="lg:col-span-4 bg-white rounded-xl border border-stone-200 shadow-xs overflow-hidden">
                        <div className="p-4 border-b border-stone-200">
                          <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
                            Daftar Tanggal Diblokir ({schedule.length})
                          </h4>
                        </div>

                        <div className="divide-y divide-stone-100 text-xs">
                          {schedule.map((blk) => (
                            <div key={blk.date} className="p-4 flex items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-stone-900">
                                  {formatIndonesianDate(blk.date)}
                                </span>
                                <span className="block text-stone-500 text-[11px] mt-0.5">
                                  {blk.reason}
                                </span>
                              </div>
                              <button
                                onClick={() => onRemoveScheduleBlock(blk.date)}
                                className="p-1.5 text-stone-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors shrink-0"
                                title="Buka blokir tanggal ini"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}

                          {schedule.length === 0 && (
                            <div className="p-8 text-center text-xs text-stone-500">
                              Tidak ada tanggal yang diblokir saat ini.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB 4: PACKAGES (DAFTAR HARGA, KATEGORI, JENIS ACARA) */}
              {effectiveTab === 'packages' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-2">
                      <p className="text-xs text-stone-600">
                        Kelola paket Make up &amp; Dekorasi, harga, durasi pengerjaan, dan checklist fasilitas yang tampil di website publik.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg text-xs">
                          <button
                            type="button"
                            onClick={() => setPackageDivisionFilter('all')}
                            className={`px-3 py-1 rounded-md font-medium transition-colors ${
                              packageDivisionFilter === 'all'
                                ? 'bg-stone-900 text-white'
                                : 'text-stone-600 hover:text-stone-900'
                            }`}
                          >
                            Semua Paket
                          </button>
                          {serviceCategories
                            .filter((cat) => cat.isActive)
                            .map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setPackageDivisionFilter(cat.id)}
                                className={`px-3 py-1 rounded-md font-medium transition-colors ${
                                  packageDivisionFilter === cat.id
                                    ? 'bg-stone-900 text-white'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                {cat.name.split(' ')[0]}
                              </button>
                            ))}
                        </div>

                        <select
                          value={packageEventFilter}
                          onChange={(e) => setPackageEventFilter(e.target.value)}
                          className="px-3 py-1.5 border border-stone-200 rounded-lg bg-white text-xs text-stone-700 font-medium focus:outline-none"
                          aria-label="Filter Jenis Acara"
                        >
                          <option value="all">Semua Jenis Acara</option>
                          {eventTypes
                            .filter((ev) => ev.isActive)
                            .map((ev) => (
                              <option key={ev.id} value={ev.id}>
                                {ev.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setEditingPkg(null);
                        setPkgName('');
                        setPkgCategory(
                          packageEventFilter !== 'all'
                            ? packageEventFilter
                            : eventTypes[0]?.id || 'wedding'
                        );
                        setPkgDivision(
                          packageDivisionFilter !== 'all'
                            ? packageDivisionFilter
                            : serviceCategories[0]?.id || 'makeup'
                        );
                        setPkgPrice(3500000);
                        setPkgDuration(3);
                        setPkgDescription('');
                        setPkgInclusions(['']);
                        setPkgImage('');
                        setPackageModalOpen(true);
                      }}
                      className="px-3.5 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg hover:bg-stone-800 transition-colors flex items-center gap-1.5 self-start sm:self-auto shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Paket Baru</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {packages
                      .filter((pkg) => {
                        const divId = pkg.serviceDivision || getPackageDivision(pkg);
                        const matchDiv =
                          packageDivisionFilter === 'all' || divId === packageDivisionFilter;
                        const matchEvent =
                          packageEventFilter === 'all' || pkg.category === packageEventFilter;
                        return matchDiv && matchEvent;
                      })
                      .map((pkg) => {
                        const divId = pkg.serviceDivision || getPackageDivision(pkg);
                        const divLabel =
                          serviceCategories.find((c) => c.id === divId)?.name.split(' ')[0] ||
                          (divId === 'decor' ? 'Decor' : 'Makeup');
                        const eventLabel =
                          eventTypes.find((ev) => ev.id === pkg.category)?.name || pkg.category;
                        return (
                          <div
                            key={pkg.id}
                            className="bg-white rounded-xl border border-stone-200/90 shadow-xs flex flex-col justify-between overflow-hidden"
                          >
                            <div>
                              {pkg.image ? (
                                <div className="aspect-16/9 bg-stone-100 relative overflow-hidden border-b border-stone-100">
                                  <img
                                    src={pkg.image}
                                    alt={pkg.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ) : (
                                <div className="aspect-16/9 bg-stone-50 border-b border-stone-100 flex flex-col items-center justify-center gap-1 text-stone-400">
                                  <ImageIcon className="w-6 h-6 text-stone-300" />
                                  <span className="text-[11px]">Belum ada foto paket</span>
                                </div>
                              )}

                              <div className="p-5 pb-0">
                                <div className="flex items-center justify-between text-xs text-stone-600 mb-2">
                                  <span className="uppercase font-bold tracking-wider text-[11px]">
                                    {divLabel} · {eventLabel}
                                  </span>
                                  <span className="font-serif font-bold text-base text-stone-900 tabular-nums">
                                    {formatRupiah(pkg.price)}
                                  </span>
                                </div>
                                <h4 className="font-serif text-lg font-normal text-stone-900">{pkg.name}</h4>
                                <p className="text-xs text-stone-600 mt-1 line-clamp-2">{pkg.description}</p>
                                <p className="text-xs text-stone-600 mt-2">
                                  Durasi: {pkg.durationHours} Jam · {pkg.inclusions.length} Fasilitas / Layanan
                                </p>
                                {pkg.inclusions.length > 0 && (
                                  <ul className="mt-3 pt-3 border-t border-stone-100 space-y-1.5">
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

                            <div className="m-5 mt-4 pt-3 border-t border-stone-100 flex items-center justify-end gap-2 text-xs">
                              <button
                                onClick={() => {
                                  setEditingPkg(pkg);
                                  setPkgName(pkg.name);
                                  setPkgCategory(pkg.category);
                                  setPkgDivision(pkg.serviceDivision || getPackageDivision(pkg));
                                  setPkgPrice(pkg.price);
                                  setPkgDuration(pkg.durationHours);
                                  setPkgDescription(pkg.description);
                                  setPkgInclusions(pkg.inclusions.length > 0 ? [...pkg.inclusions] : ['']);
                                  setPkgImage(pkg.image || '');
                                  setPackageModalOpen(true);
                                }}
                                className="p-1.5 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-md"
                                title="Edit Paket & Fasilitas"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => {
                                  if (confirm(`Hapus paket "${pkg.name}"?`)) {
                                    onDeletePackage(pkg.id);
                                  }
                                }}
                                className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* TAB 4B: KATEGORI PAKET */}
              {effectiveTab === 'package-categories' && (
                <PackageCatalogMetaPanel
                  mode="categories"
                  packages={packages}
                  categories={serviceCategories}
                  eventTypes={eventTypes}
                  onSaveCategories={
                    onSaveServiceCategories || ((cats) => store.saveServiceCategories(cats))
                  }
                  onSaveEventTypes={
                    onSaveEventTypes || ((evts) => store.saveEventTypes(evts))
                  }
                  onNavigateToPackages={(catId) => {
                    setPackageDivisionFilter(catId);
                    setPackageEventFilter('all');
                    setActiveTab('packages');
                  }}
                />
              )}

              {/* TAB 4C: JENIS ACARA */}
              {effectiveTab === 'package-event-types' && (
                <PackageCatalogMetaPanel
                  mode="event-types"
                  packages={packages}
                  categories={serviceCategories}
                  eventTypes={eventTypes}
                  onSaveCategories={
                    onSaveServiceCategories || ((cats) => store.saveServiceCategories(cats))
                  }
                  onSaveEventTypes={
                    onSaveEventTypes || ((evts) => store.saveEventTypes(evts))
                  }
                  onNavigateToPackages={(eventId) => {
                    setPackageDivisionFilter('all');
                    setPackageEventFilter(eventId);
                    setActiveTab('packages');
                  }}
                />
              )}

              {/* TAB: LAYANAN (CHECKOUT DI AREA DASHBOARD) */}
              {effectiveTab === 'services' && (
                <ServiceCheckoutCatalogPanel
                  packages={packages}
                  categories={serviceCategories}
                  eventTypes={eventTypes}
                  promotions={promotions}
                  onCheckoutPackage={(pkg) => {
                    setSelectedPkgForDashboardBooking(pkg);
                    setIsBookingModalOpen(true);
                  }}
                  onOpenCustomCheckout={() => {
                    setSelectedPkgForDashboardBooking(null);
                    setIsBookingModalOpen(true);
                  }}
                />
              )}

              {/* TAB 5: PORTFOLIO */}
              {effectiveTab === 'portfolio' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-stone-600">
                      Dokumentasikan hasil riasan pengantin dan wisuda dengan rincian look dan produk yang digunakan.
                    </p>
                    <button
                      onClick={() => setPortfolioModalOpen(true)}
                      className="px-3.5 py-2 text-xs font-medium bg-stone-900 text-white rounded-lg hover:bg-stone-800 transition-colors flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Portofolio</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {portfolio.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs flex flex-col justify-between"
                      >
                        <div className="aspect-4/3 bg-stone-100 relative">
                          <img
                            src={item.image}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-3.5 flex-1 flex flex-col justify-between">
                          <div>
                            <span className="text-[11px] uppercase font-bold text-stone-600">
                              {eventTypes.find((ev) => ev.id === item.category)?.name || item.category}
                            </span>
                            <h4 className="font-serif text-base font-normal text-stone-900 leading-snug">
                              {item.title}
                            </h4>
                            <p className="text-xs text-stone-600 mt-0.5">{item.clientName}</p>
                          </div>
                          <div className="mt-3 pt-2 border-t border-stone-100 flex items-center justify-between">
                            <span className="text-[10px] text-stone-400">{item.date}</span>
                            <button
                              onClick={() => onDeletePortfolio(item.id)}
                              className="text-stone-400 hover:text-rose-600 p-1"
                              title="Hapus portofolio"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 6: REVIEWS */}
              {effectiveTab === 'reviews' && (
                <div className="space-y-4">
                  <p className="text-xs text-stone-600">
                    Kelola testimoni yang dikirimkan oleh klien. Anda dapat menyembunyikan atau memberikan balasan personal.
                  </p>

                  <div className="space-y-3">
                    {reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                      >
                        <div className="space-y-1.5 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-stone-900 text-xs">{rev.clientName}</span>
                            <span className="text-[11px] text-amber-500">{'★'.repeat(rev.rating)}</span>
                            <span className="text-[11px] text-stone-400">({rev.eventType})</span>
                          </div>
                          <p className="text-xs text-stone-700 italic">"{rev.comment}"</p>

                          {rev.adminReply && (
                            <div className="mt-2 p-2.5 bg-stone-50 rounded-lg text-xs text-stone-600">
                              <span className="font-semibold text-stone-800 block text-[11px]">
                                Balasan Anda:
                              </span>
                              <span>{rev.adminReply}</span>
                            </div>
                          )}

                          {replyingReviewId === rev.id && (
                            <div className="mt-2 flex gap-2">
                              <input
                                type="text"
                                placeholder="Tulis ucapan terima kasih atau balasan hangat..."
                                value={replyText}
                                onChange={(e) => setReplyText(e.target.value)}
                                className="flex-1 px-3 py-1.5 text-xs border border-stone-200 rounded-lg focus:outline-none"
                              />
                              <button
                                onClick={() => {
                                  onReplyReview(rev.id, replyText);
                                  setReplyingReviewId(null);
                                  setReplyText('');
                                }}
                                className="px-3 py-1.5 bg-stone-900 text-white rounded-lg text-xs font-medium"
                              >
                                Kirim
                              </button>
                              <button
                                onClick={() => setReplyingReviewId(null)}
                                className="px-2 py-1.5 text-xs text-stone-500"
                              >
                                Batal
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
                          <button
                            onClick={() => onToggleReviewPublish(rev.id)}
                            className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                              rev.isPublished
                                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                          >
                            {rev.isPublished ? 'Tampil di Web' : 'Disembunyikan'}
                          </button>

                          <button
                            onClick={() => {
                              setReplyingReviewId(rev.id);
                              setReplyText(rev.adminReply || '');
                            }}
                            className="px-2.5 py-1 text-xs text-stone-700 hover:bg-stone-100 rounded-md"
                          >
                            Balas
                          </button>

                          <button
                            onClick={() => onDeleteReview(rev.id)}
                            className="p-1 text-stone-400 hover:text-rose-600 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 7P: SETTING -> PROFIL & ALAMAT STUDIO */}
              {effectiveTab === 'settings-profile' && canManageSettings && (
                <StudioProfileEditor
                  profile={profile}
                  onSaveProfile={onUpdateProfile}
                  onPreviewHomepage={handleBackToPublic}
                />
              )}

              {/* TAB 7A: SETTING -> HOMEPAGE (SECTION BY SECTION) */}
              {effectiveTab === 'settings-homepage' && canManageSettings && (
                <HomepageSettingsEditor
                  homepageConfig={homepageConfig}
                  profile={profile}
                  onSaveHomepageConfig={(cfg) => onUpdateHomepageConfig && onUpdateHomepageConfig(cfg)}
                  onSaveProfile={onUpdateProfile}
                  onResetHomepageConfig={() => onResetHomepageConfig && onResetHomepageConfig()}
                  onPreviewHomepage={handleBackToPublic}
                />
              )}

              {/* TAB 7B: SETTING -> MANAJEMEN AKUN & ROLE */}
              {effectiveTab === 'settings-users' && canManageSettings && (
                <UserManagementPanel
                  authToken={authToken}
                  currentUser={currentUser}
                  showUserDirectory={true}
                  onProfileUpdated={(updated) => setCurrentUser(updated)}
                />
              )}

              {/* TAB 7C: SETTING -> INTEGRASI & KEAMANAN */}
              {effectiveTab === 'settings-templates' && canManageSettings && (
                <MessageTemplatesPanel
                  settings={settings}
                  profile={profile}
                  bookings={bookings}
                  authToken={authToken}
                  hasFonnteToken={Boolean(envDiagnostics?.hasFonnteToken)}
                  onUpdateSettings={onUpdateSettings}
                  onAddReminderLog={onAddReminderLog}
                />
              )}

              {effectiveTab === 'settings' && canManageSettings && (
                <div className="max-w-4xl space-y-8">
                  {/* Fonnte Section */}
                  <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-stone-900 font-serif text-lg font-semibold">
                        <MessageCircle className="w-5 h-5 text-emerald-600" />
                        <span>Integrasi Fonnte (Otomasi WhatsApp)</span>
                      </div>
                      <span
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-md border ${
                          envDiagnostics?.hasFonnteToken
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {envDiagnostics?.hasFonnteToken
                          ? 'Token Aman di Server Aktif'
                          : 'Manual WhatsApp Langsung'}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Fonnte memungkinkan pengiriman notifikasi pesanan, pembayaran, tagihan terlambat (3–30 hari), dan pengingat jadwal (H-7, H-3, H-1, Hari-H) langsung melalui server agar token tidak pernah terekspos di browser pengunjung.
                    </p>

                    <div className="p-3 bg-stone-50 border border-stone-200/80 rounded-lg text-[11px] text-stone-600 space-y-1">
                      <div>
                        ENV <code className="font-mono text-stone-800">FONNTE_API_TOKEN</code>:{' '}
                        <strong className={envDiagnostics?.hasFonnteToken ? 'text-emerald-700' : 'text-amber-700'}>
                          {envDiagnostics?.hasFonnteToken ? 'Terdeteksi di Server' : 'Belum diset di Secrets'}
                        </strong>
                      </div>
                      <p className="text-stone-500">
                        Demi keamanan, token API Fonnte (<a href="https://fonnte.com" target="_blank" rel="noreferrer" className="underline">fonnte.com</a>) hanya disimpan pada variabel lingkungan server (<code className="font-mono">.env</code> / panel Secrets) dan tidak pernah disimpan di browser.
                      </p>
                    </div>

                    <div className="space-y-2 text-xs pt-1">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoSendConfirmation}
                          onChange={(e) => setAutoSendConfirmation(e.target.checked)}
                          className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                        />
                        <span className="text-stone-700 font-medium">
                          Kirim konfirmasi otomatis saat booking baru masuk
                        </span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoSendReminderH3}
                          onChange={(e) => setAutoSendReminderH3(e.target.checked)}
                          className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                        />
                        <span className="text-stone-700 font-medium">
                          Aktifkan template pengingat otomatis H-3 (Persiapan Kulit)
                        </span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoSendReminderH1}
                          onChange={(e) => setAutoSendReminderH1(e.target.checked)}
                          className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                        />
                        <span className="text-stone-700 font-medium">
                          Aktifkan template pengingat otomatis H-1 (Konfirmasi Jam Hadir)
                        </span>
                      </label>
                    </div>

                    <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={fonnteBusy}
                        onClick={handleSaveFonnteAutomation}
                        className="px-4 py-2 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                      >
                        Simpan Pengaturan Fonnte
                      </button>
                      <button
                        type="button"
                        disabled={fonnteBusy}
                        onClick={handleTestFonnte}
                        className="px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 rounded-lg font-medium transition-colors whitespace-nowrap"
                      >
                        Uji Koneksi Device
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('settings-templates')}
                        className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-medium transition-colors whitespace-nowrap"
                      >
                        Buka Editor Template Pesan &rarr;
                      </button>
                      {fonnteSaveNotice && (
                        <span className="text-xs text-emerald-700 font-medium">
                          {fonnteSaveNotice}
                        </span>
                      )}
                    </div>

                    {fonnteStatus && (
                      <p className="text-[11px] text-stone-700 font-medium p-2.5 bg-stone-50 border border-stone-200 rounded-lg">
                        Status: {fonnteStatus}
                      </p>
                    )}
                  </div>

                  {/* Supabase Section */}
                  <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-stone-900 font-serif text-lg font-semibold">
                        <Database className="w-5 h-5 text-emerald-600" />
                        <span>Database Server &amp; Supabase</span>
                      </div>
                      <span className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                        RLS Ketat &amp; Server Storage Aktif
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Semua data otomatis tersimpan di penyimpanan server aplikasi. Hubungkan proyek <strong>Supabase</strong> Anda di bawah ini untuk cadangan cloud PostgreSQL. Script SQL sudah dilengkapi perlindungan Row Level Security (RLS) ketat sehingga data klien, booking, dan kas keuangan hanya bisa diakses melalui server menggunakan <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>.
                    </p>

                    {envDiagnostics && (
                      <div className="p-3 bg-stone-50 border border-stone-200/80 rounded-lg flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-stone-600">
                        <span>
                          ENV <code className="font-mono text-stone-800">SUPABASE_URL</code>:{' '}
                          <strong className={envDiagnostics.hasSupabaseUrl ? 'text-emerald-700' : 'text-stone-500'}>
                            {envDiagnostics.hasSupabaseUrl ? 'Terdeteksi' : 'Manual UI'}
                          </strong>
                        </span>
                        <span>
                          ENV <code className="font-mono text-stone-800">SUPABASE_SERVICE_ROLE_KEY</code>:{' '}
                          <strong className={envDiagnostics.hasSupabaseServiceRole ? 'text-emerald-700' : 'text-amber-700'}>
                            {envDiagnostics.hasSupabaseServiceRole
                              ? 'Aktif di Server'
                              : 'Wajib diset di Secrets untuk Push/Pull'}
                          </strong>
                        </span>
                      </div>
                    )}

                    <div className="space-y-3 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-stone-700 mb-1">
                            Supabase Project URL
                          </label>
                          <input
                            type="text"
                            placeholder="https://xyzcompany.supabase.co"
                            value={supabaseUrl}
                            onChange={(e) => setSupabaseUrl(e.target.value)}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono text-xs focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-stone-700 mb-1">
                            Supabase Anon Public Key
                          </label>
                          <input
                            type="password"
                            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                            value={supabaseAnonKey}
                            onChange={(e) => setSupabaseAnonKey(e.target.value)}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono text-xs focus:outline-none"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={supabaseSyncEnabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSupabaseSyncEnabled(checked);
                            handleSaveSupabase(checked);
                          }}
                          className="rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                        />
                        <span className="text-xs font-medium text-stone-700">
                          Aktifkan sinkronisasi otomatis ke Supabase setiap ada perubahan data
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={supabaseBusy}
                          onClick={() => handleSaveSupabase(supabaseSyncEnabled)}
                          className="px-4 py-2 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                        >
                          Simpan Konfigurasi
                        </button>
                        <button
                          type="button"
                          disabled={supabaseBusy}
                          onClick={handleTestSupabase}
                          className="px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 rounded-lg font-medium transition-colors"
                        >
                          Uji Koneksi &amp; Cek 8 Tabel
                        </button>
                        <button
                          type="button"
                          disabled={supabaseBusy}
                          onClick={handlePushSupabase}
                          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                        >
                          Push Data ke Supabase
                        </button>
                        <button
                          type="button"
                          disabled={supabaseBusy}
                          onClick={handlePullSupabase}
                          className="px-4 py-2 bg-white hover:bg-stone-50 disabled:opacity-60 text-stone-800 border border-stone-300 rounded-lg font-medium transition-colors"
                        >
                          Tarik Data dari Supabase
                        </button>
                        <button
                          type="button"
                          onClick={handleCopySql}
                          className="px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-medium transition-colors flex items-center gap-1.5"
                        >
                          {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedSql ? 'Tersalin ke Clipboard!' : 'Salin Script SQL Schema'}</span>
                        </button>
                      </div>

                      {supabaseStatus && (
                        <p className="text-[11px] text-stone-700 font-medium p-2.5 bg-stone-50 border border-stone-200 rounded-lg">
                          Status: {supabaseStatus}
                        </p>
                      )}

                      {supabaseTablesStatus.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                          {supabaseTablesStatus.map((t) => (
                            <div
                              key={t.table}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono flex items-center justify-between gap-1 ${
                                t.exists
                                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                  : 'bg-rose-50/70 border-rose-200 text-rose-800'
                              }`}
                              title={t.error || 'Siap'}
                            >
                              <span className="truncate">{t.table}</span>
                              <span>{t.exists ? '✓' : '✕'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Cloudflare R2 Section */}
                  <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-stone-900 font-serif text-lg font-semibold">
                        <Cloud className="w-5 h-5 text-amber-600" />
                        <span>Penyimpanan Media Cloudflare R2</span>
                      </div>
                      <span
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-md border ${
                          envDiagnostics?.hasR2AccessKeyId && envDiagnostics?.hasR2SecretAccessKey
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {envDiagnostics?.hasR2AccessKeyId && envDiagnostics?.hasR2SecretAccessKey
                          ? 'Kredensial R2 Server Siap'
                          : 'Fallback Storage Server Aktif'}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Cloudflare R2 digunakan untuk menyimpan logo brand, foto paket layanan, portofolio, dan bukti pembayaran secara permanen tanpa biaya egress bandwidth.
                    </p>

                    <div className="p-3 bg-stone-50 border border-stone-200/80 rounded-lg text-[11px] text-stone-600 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          ENV <code className="font-mono text-stone-800">R2_ACCESS_KEY_ID</code>:{' '}
                          <strong className={envDiagnostics?.hasR2AccessKeyId ? 'text-emerald-700' : 'text-amber-700'}>
                            {envDiagnostics?.hasR2AccessKeyId ? 'Terdeteksi di Server' : 'Belum diset di Secrets'}
                          </strong>
                        </span>
                        <span>
                          ENV <code className="font-mono text-stone-800">R2_SECRET_ACCESS_KEY</code>:{' '}
                          <strong className={envDiagnostics?.hasR2SecretAccessKey ? 'text-emerald-700' : 'text-amber-700'}>
                            {envDiagnostics?.hasR2SecretAccessKey ? 'Terdeteksi di Server' : 'Belum diset di Secrets'}
                          </strong>
                        </span>
                      </div>
                      <p className="text-stone-500">
                        Demi keamanan, Access Key ID &amp; Secret Access Key R2 disimpan hanya pada variabel lingkungan server (<code className="font-mono">.env</code> / panel Secrets). Jika belum diset, foto tetap tersimpan aman di server aplikasi.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          R2 Bucket Name
                        </label>
                        <input
                          type="text"
                          placeholder="aura-atelier-media"
                          value={r2Bucket}
                          onChange={(e) => setR2Bucket(e.target.value)}
                          className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono text-xs focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          Cloudflare Account ID
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 7vpp2o52nge7h6bneh4twe"
                          value={r2AccountId}
                          onChange={(e) => setR2AccountId(e.target.value)}
                          className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono text-xs focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          R2 Public Domain / r2.dev URL
                        </label>
                        <input
                          type="text"
                          placeholder="https://pub-xxxx.r2.dev"
                          value={r2PublicDomain}
                          onChange={(e) => setR2PublicDomain(e.target.value)}
                          className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono text-xs focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={r2Busy}
                        onClick={handleSaveR2}
                        className="px-4 py-2 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                      >
                        Simpan Pengaturan R2
                      </button>
                      <button
                        type="button"
                        disabled={r2Busy}
                        onClick={handleTestR2}
                        className="px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 rounded-lg font-medium transition-colors"
                      >
                        Uji Koneksi Bucket R2
                      </button>
                      <label className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg font-medium cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Uji Upload Gambar</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setR2Busy(true);
                            setR2Status('Mengunggah file uji coba...');
                            try {
                              const uploaded = await uploadMediaAsset(file, {
                                folder: 'misc',
                                authToken,
                              });
                              setR2Status(
                                `Berhasil upload ke ${
                                  uploaded.storage === 'cloudflare_r2'
                                    ? 'Cloudflare R2'
                                    : 'Server Storage (Fallback)'
                                }: ${uploaded.url}`
                              );
                            } catch (err: unknown) {
                              setR2Status(
                                err instanceof Error ? err.message : 'Gagal upload gambar uji coba.'
                              );
                            } finally {
                              setR2Busy(false);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    </div>

                    {r2Status && (
                      <p className="text-[11px] text-stone-700 font-medium p-2.5 bg-stone-50 border border-stone-200 rounded-lg break-all">
                        Status: {r2Status}
                      </p>
                    )}
                  </div>

                  {/* Personal Password Change */}
                  <UserManagementPanel
                    authToken={authToken}
                    currentUser={currentUser}
                    showUserDirectory={false}
                    onProfileUpdated={(updated) => setCurrentUser(updated)}
                  />
                </div>
              )}

              {/* ADMIN & CLIENT: PROFIL & KEAMANAN AKUN */}
              {effectiveTab === 'account-security' && (
                <UserManagementPanel
                  authToken={authToken}
                  currentUser={currentUser}
                  showUserDirectory={false}
                  onProfileUpdated={(updated) => setCurrentUser(updated)}
                />
              )}

              {/* DASHBOARD & CLIENT PORTAL: PILIH LAYANAN (BOOKING) */}
              {effectiveTab === 'client-services' && (
                <div className="max-w-6xl">
                  <ServiceCheckoutCatalogPanel
                    packages={packages}
                    categories={serviceCategories}
                    eventTypes={eventTypes}
                    promotions={promotions}
                    onCheckoutPackage={(pkg) => {
                      setSelectedPkgForDashboardBooking(pkg);
                      setIsBookingModalOpen(true);
                    }}
                    onOpenCustomCheckout={() => {
                      setSelectedPkgForDashboardBooking(null);
                      setIsBookingModalOpen(true);
                    }}
                  />
                </div>
              )}

              {/* CLIENT PORTAL: PESANAN SAYA */}
              {effectiveTab === 'client-bookings' && isClientRole && (
                <div className="max-w-4xl space-y-6">
                  <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="font-serif text-lg font-normal text-stone-900">
                        Halo, {currentUser.name}
                      </h3>
                      <p className="text-xs text-stone-500 mt-1">
                        Pantau jadwal rias Anda yang terdaftar dengan email <strong className="text-stone-700">{currentUser.email}</strong>.
                      </p>
                    </div>
                    <a
                      href="/"
                      onClick={(e) => {
                        e.preventDefault();
                        handleBackToPublic();
                      }}
                      className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium whitespace-nowrap self-start sm:self-auto"
                    >
                      Buat Booking Baru
                    </a>
                  </div>

                  <div className="bg-white rounded-xl border border-stone-200 shadow-xs overflow-hidden">
                    <div className="p-4 border-b border-stone-200">
                      <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
                        Riwayat &amp; Jadwal Pesanan Anda ({clientPersonalBookings.length})
                      </h4>
                    </div>
                    <div className="divide-y divide-stone-100 text-xs">
                      {clientPersonalBookings.map((b) => (
                        <div
                          key={b.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-stone-900">{b.serviceName}</span>
                              <span className="font-mono text-[11px] text-stone-400">
                                #{b.bookingCode}
                              </span>
                            </div>
                            <p className="text-stone-600 mt-1">
                              {formatIndonesianDate(b.eventDate)} · Pukul {b.eventTime} WIB · {b.eventLocation}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setSelectedInvoiceBooking(b)}
                              className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors"
                              title="Lihat & cetak kwitansi resmi"
                            >
                              <FileText className="w-3.5 h-3.5 text-stone-600" />
                              <span>Kwitansi</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedRundownBooking(b)}
                              className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors"
                              title="Lihat alur waktu rias Hari-H"
                            >
                              <Clock className="w-3.5 h-3.5 text-stone-600" />
                              <span>Rundown</span>
                            </button>
                            <span className="font-serif font-bold text-stone-900 tabular-nums">
                              {formatRupiah(b.totalPrice)}
                            </span>
                            <span
                              className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize ${
                                b.status === 'confirmed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : b.status === 'pending'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-stone-100 text-stone-700'
                              }`}
                            >
                              {b.status === 'confirmed' ? 'Dikonfirmasi' : b.status === 'pending' ? 'Menunggu DP' : b.status}
                            </span>
                          </div>
                        </div>
                      ))}
                      {clientPersonalBookings.length === 0 && (
                        <div className="p-8 text-center text-stone-500">
                          Belum ada pesanan yang terhubung dengan akun Anda. Gunakan email yang sama saat melakukan pemesanan di halaman beranda.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* CLIENT PORTAL: ULASAN SAYA */}
              {effectiveTab === 'client-reviews' && isClientRole && (
                <div className="max-w-4xl space-y-6">
                  {onSubmitReview && (
                    <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-4">
                      <h3 className="font-serif text-lg font-normal text-stone-900">
                        Bagikan Pengalaman Rias Anda
                      </h3>
                      {clientReviewNotice && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                          {clientReviewNotice}
                        </div>
                      )}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!clientReviewComment.trim()) return;
                          onSubmitReview({
                            clientName: currentUser.name,
                            eventType: clientReviewEvent,
                            rating: clientReviewRating,
                            comment: clientReviewComment.trim(),
                            eventDate: new Date().toISOString().split('T')[0],
                          });
                          setClientReviewComment('');
                          setClientReviewNotice('Terima kasih! Ulasan Anda berhasil dikirim.');
                          setTimeout(() => setClientReviewNotice(''), 4000);
                        }}
                        className="space-y-3 text-xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold text-stone-700 mb-1">
                              Jenis Acara
                            </label>
                            <select
                              value={clientReviewEvent}
                              onChange={(e) => setClientReviewEvent(e.target.value)}
                              className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white text-stone-900"
                            >
                              {eventTypes
                                .filter((ev) => ev.isActive)
                                .map((ev) => (
                                  <option key={ev.id} value={ev.name}>
                                    {ev.name}
                                  </option>
                                ))}
                              {!eventTypes.some(
                                (ev) => ev.isActive && ev.name === clientReviewEvent
                              ) && (
                                <option value={clientReviewEvent}>{clientReviewEvent}</option>
                              )}
                            </select>
                          </div>
                          <div>
                            <label className="block font-semibold text-stone-700 mb-1">
                              Penilaian (1 - 5 Bintang)
                            </label>
                            <select
                              value={clientReviewRating}
                              onChange={(e) => setClientReviewRating(Number(e.target.value))}
                              className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-white text-stone-900"
                            >
                              {[5, 4, 3, 2, 1].map((n) => (
                                <option key={n} value={n}>
                                  {'★'.repeat(n)} ({n}/5)
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block font-semibold text-stone-700 mb-1">
                            Cerita &amp; Testimoni Anda *
                          </label>
                          <textarea
                            rows={3}
                            required
                            placeholder="Ceritakan hasil riasan, ketahanan makeup, dan pelayanan tim kami..."
                            value={clientReviewComment}
                            onChange={(e) => setClientReviewComment(e.target.value)}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                          ></textarea>
                        </div>
                        <button
                          type="submit"
                          className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium"
                        >
                          Kirim Ulasan
                        </button>
                      </form>
                    </div>
                  )}

                  <div className="space-y-3">
                    {reviews
                      .filter((r) => r.isPublished)
                      .map((rev) => (
                        <div
                          key={rev.id}
                          className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs space-y-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-stone-900">{rev.clientName}</span>
                            <span className="text-amber-500">{'★'.repeat(rev.rating)}</span>
                            <span className="text-stone-400">({rev.eventType})</span>
                          </div>
                          <p className="text-stone-700 italic">"{rev.comment}"</p>
                          {rev.adminReply && (
                            <p className="text-[11px] text-stone-500 pt-1">
                              Balasan Atelier: {rev.adminReply}
                            </p>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </main>

      {/* DISPATCH REMINDER MODAL */}
      {reminderModalBooking && (
        <div className="fixed inset-0 z-60 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-stone-200 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div>
                <span className="text-[10px] uppercase font-semibold text-stone-500">
                  Kirim Pesan Template Otomatis · 1-Klik
                </span>
                <h4 className="font-serif text-xl font-normal text-stone-900">
                  Kirim Pesan ke {reminderModalBooking.clientName}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setReminderModalBooking(null)}
                className="p-1 rounded-md text-stone-400 hover:text-stone-700 text-lg leading-none"
              >
                &times;
              </button>
            </div>

            {/* Selector: All 12 Message Templates */}
            <div className="space-y-2.5">
              <label className="block font-semibold text-stone-700">
                Pilih Template Pesan ({MESSAGE_TEMPLATE_DEFINITIONS.length} tersedia):
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {MESSAGE_TEMPLATE_DEFINITIONS.map((tplDef) => (
                  <button
                    key={tplDef.key}
                    type="button"
                    onClick={() => {
                      setSelectedReminderType(tplDef.key);
                      setReminderDispatchStatus('');
                    }}
                    className={`px-2.5 py-2 text-left font-medium rounded-lg border transition-colors ${
                      selectedReminderType === tplDef.key
                        ? 'bg-stone-900 text-white border-stone-900 shadow-2xs'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <span className="block text-[11px] truncate">{tplDef.shortLabel}</span>
                    <span
                      className={`block text-[9px] truncate mt-0.5 ${
                        selectedReminderType === tplDef.key ? 'text-stone-300' : 'text-stone-400'
                      }`}
                    >
                      {tplDef.category === 'orders'
                        ? 'Pesanan & Bayar'
                        : tplDef.category === 'overdue'
                        ? 'Terlambat'
                        : 'Acara & Ulasan'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Preview of Generated Message */}
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Pratinjau Pesan yang Akan Dikirim:
              </label>
              <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl max-h-56 overflow-y-auto text-stone-700 font-mono text-[11px] whitespace-pre-wrap leading-relaxed">
                {(() => {
                  const overdueDays = computeBookingOverdueDays(reminderModalBooking);
                  return generateTemplateMessage(
                    selectedReminderType,
                    reminderModalBooking,
                    profile,
                    settings,
                    {
                      overdueDays: overdueDays > 0 ? overdueDays : undefined,
                    }
                  );
                })()}
              </div>
            </div>

            {/* Status Feedback */}
            {reminderDispatchStatus && (
              <div className="p-3 bg-stone-100 rounded-lg text-stone-800 text-[11px]">
                {reminderDispatchStatus}
              </div>
            )}

            {/* Actions */}
            <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDispatchReminder(true)}
                disabled={isSendingFonnte}
                className="w-full py-2.5 px-4 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5 text-stone-900" />
                <span>
                  {isSendingFonnte
                    ? 'Mengirim via Fonnte...'
                    : 'Kirim Otomatis via Fonnte Gateway'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleDispatchReminder(false)}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Buka WhatsApp Langsung (1-Klik)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PACKAGE EDIT / ADD MODAL */}
      {packageModalOpen && (
        <div className="fixed inset-0 z-60 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-stone-200 text-xs overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100 shrink-0">
              <h4 className="font-serif text-xl font-normal text-stone-900">
                {editingPkg ? 'Edit Paket Layanan' : 'Tambah Paket Baru'}
              </h4>
              <button
                type="button"
                onClick={() => setPackageModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePackage} className="p-6 space-y-4 overflow-y-auto">
              {/* Foto Paket / Layanan */}
              <div className="space-y-2">
                <label className="block font-semibold text-stone-700">Foto Paket / Layanan</label>
                <div className="flex flex-col sm:flex-row gap-3 items-start">
                  <div className="w-full sm:w-36 aspect-16/9 rounded-lg border border-stone-200 bg-stone-50 overflow-hidden flex items-center justify-center shrink-0">
                    {pkgImage ? (
                      <img
                        src={pkgImage}
                        alt={pkgName || 'Preview foto paket'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-stone-400">
                        <ImageIcon className="w-5 h-5 text-stone-300" />
                        <span className="text-[10px]">Belum ada foto</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 w-full space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-[11px] font-medium cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Foto</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const uploaded = await uploadMediaAsset(file, {
                                folder: 'packages',
                                authToken,
                              });
                              setPkgImage(uploaded.url);
                            } finally {
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                      {pkgImage && (
                        <button
                          type="button"
                          onClick={() => setPkgImage('')}
                          className="px-2.5 py-1.5 text-[11px] text-rose-600 hover:bg-rose-50 rounded-lg font-medium transition-colors"
                        >
                          Hapus Foto
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="Atau tempel URL foto paket..."
                      value={pkgImage.startsWith('data:') ? '' : pkgImage}
                      onChange={(e) => setPkgImage(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-stone-200 rounded-lg text-[11px] text-stone-800"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Nama Paket *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Akad & Resepsi Signature"
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Kategori Layanan</label>
                  <select
                    value={pkgDivision}
                    onChange={(e) => setPkgDivision(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 bg-white"
                  >
                    {serviceCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Jenis Acara</label>
                  <select
                    value={pkgCategory}
                    onChange={(e) => setPkgCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 bg-white"
                  >
                    {eventTypes.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Harga (IDR) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="50000"
                    value={pkgPrice}
                    onChange={(e) => setPkgPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Durasi (Jam)</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={pkgDuration}
                    onChange={(e) => setPkgDuration(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Deskripsi Singkat *
                </label>
                <textarea
                  required
                  rows={2}
                  value={pkgDescription}
                  onChange={(e) => setPkgDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                ></textarea>
              </div>

              {/* Fasilitas / Layanan Repeater */}
              <div className="space-y-2.5 pt-1">
                <div>
                  <label className="block font-semibold text-stone-700">
                    Fasilitas / Layanan Termasuk ({pkgInclusions.length})
                  </label>
                  <span className="text-[11px] text-stone-400">
                    Tambahkan item fasilitas satu per satu menggunakan tombol Tambah Fasilitas / Layanan di bawah.
                  </span>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {pkgInclusions.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 bg-stone-50 p-1.5 rounded-lg border border-stone-200/80"
                    >
                      <span className="w-6 h-6 rounded-md bg-white border border-stone-200 text-[10px] font-semibold text-stone-500 flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        placeholder={
                          idx === 0
                            ? 'Contoh: Makeup Pengantin Akad + Resepsi'
                            : idx === 1
                            ? 'Contoh: 1x Standby Touch-up'
                            : 'Nama fasilitas / layanan...'
                        }
                        value={item}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPkgInclusions((prev) =>
                            prev.map((row, rowIdx) => (rowIdx === idx ? val : row))
                          );
                        }}
                        className="flex-1 px-2.5 py-1.5 bg-white border border-stone-200 rounded-md text-stone-900 focus:outline-none focus:border-stone-400"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPkgInclusions((prev) => {
                            if (prev.length <= 1) return [''];
                            return prev.filter((_, rowIdx) => rowIdx !== idx);
                          });
                        }}
                        className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors shrink-0"
                        title={pkgInclusions.length <= 1 ? 'Kosongkan baris' : 'Hapus fasilitas ini'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setPkgInclusions((prev) => [...prev, ''])}
                  className="w-full py-2 border border-dashed border-stone-300 hover:border-stone-400 hover:bg-stone-50 text-stone-700 rounded-lg font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Fasilitas / Layanan</span>
                </button>
              </div>

              <div className="pt-3 border-t border-stone-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPackageModalOpen(false)}
                  className="px-4 py-2 text-stone-600 hover:text-stone-900"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-stone-900 text-white rounded-lg hover:bg-stone-800 font-medium"
                >
                  Simpan Paket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PORTFOLIO ADD MODAL */}
      {portfolioModalOpen && (
        <div className="fixed inset-0 z-60 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <h4 className="font-serif text-xl font-normal text-stone-900">
                Tambah Dokumentasi Portofolio
              </h4>
              <button
                onClick={() => setPortfolioModalOpen(false)}
                className="p-1 rounded-md text-stone-400 hover:text-stone-700"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSavePortfolio} className="space-y-3">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Judul Riasan *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Modern Sundanese Siger Glow"
                  value={portTitle}
                  onChange={(e) => setPortTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Kategori</label>
                  <select
                    value={portCategory}
                    onChange={(e) => setPortCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                  >
                    {eventTypes
                      .filter((ev) => ev.isActive)
                      .map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Nama Klien</label>
                  <input
                    type="text"
                    placeholder="Nadia S."
                    value={portClient}
                    onChange={(e) => setPortClient(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Foto Setelah Rias (After) *
                  </label>
                  <label className="w-full mb-1.5 py-1.5 px-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-[11px] font-medium cursor-pointer flex items-center justify-center gap-1.5 transition-colors">
                    <Upload className="w-3 h-3" />
                    <span>Upload Foto After</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const uploaded = await uploadMediaAsset(file, {
                            folder: 'portfolio',
                            authToken,
                          });
                          setPortImage(uploaded.url);
                        } finally {
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    required
                    value={portImage}
                    onChange={(e) => setPortImage(e.target.value)}
                    placeholder="URL / Upload foto After"
                    className="w-full px-3 py-1.5 border border-stone-200 rounded-lg text-stone-900 font-mono text-[11px]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Foto Sebelum Rias (Before)
                  </label>
                  <label className="w-full mb-1.5 py-1.5 px-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-[11px] font-medium cursor-pointer flex items-center justify-center gap-1.5 transition-colors">
                    <Upload className="w-3 h-3" />
                    <span>Upload Foto Before</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const uploaded = await uploadMediaAsset(file, {
                            folder: 'portfolio',
                            authToken,
                          });
                          setPortBeforeImage(uploaded.url);
                        } finally {
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    value={portBeforeImage}
                    onChange={(e) => setPortBeforeImage(e.target.value)}
                    placeholder="Opsional (URL / Upload Before)"
                    className="w-full px-3 py-1.5 border border-stone-200 rounded-lg text-stone-900 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Look / Konsep Rias</label>
                <input
                  type="text"
                  placeholder="Flawless Velvet Skin & Nude Terracotta Lip"
                  value={portLook}
                  onChange={(e) => setPortLook(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Keterangan / Cerita</label>
                <textarea
                  rows={2}
                  value={portDesc}
                  onChange={(e) => setPortDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                ></textarea>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPortfolioModalOpen(false)}
                  className="px-4 py-2 text-stone-600 hover:text-stone-900"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-stone-900 text-white rounded-lg hover:bg-stone-800 font-medium"
                >
                  Simpan Portofolio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DASHBOARD BOOKING MODAL */}
      <BookingModal
        isOpen={isBookingModalOpen}
        onClose={() => setIsBookingModalOpen(false)}
        packages={packages}
        profile={profile}
        schedule={schedule}
        settings={settings}
        preSelectedPackage={selectedPkgForDashboardBooking}
        existingBookings={bookings}
        promotions={promotions}
        serviceCategories={serviceCategories}
        eventTypes={eventTypes}
        onBookingCreated={(newBooking) => {
          if (onBookingCreated) {
            onBookingCreated(newBooking);
          }
          setIsBookingModalOpen(false);
          if (isClientRole) {
            setActiveTab('client-bookings');
          } else {
            setOpenMenuGroup('sales');
            setActiveTab('sales-new');
          }
        }}
      />

      {/* DETAIL PENJUALAN BARU (SALES ORDER / SO) MODAL */}
      {selectedSalesOrderDetail && (() => {
        const soCat = resolveBookingCategory(selectedSalesOrderDetail);
        const soBreak = getBookingCategoryBreakdown(selectedSalesOrderDetail);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-stone-200 shadow-2xl space-y-4 text-xs my-auto">
              <div className="flex items-start justify-between pb-3 border-b border-stone-200">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-bold text-stone-600 block">
                    Detail Sales Order · {getBookingCategoryLabel(soCat)}
                  </span>
                  <h4 className="font-serif text-xl font-normal text-stone-900 mt-0.5">
                    {selectedSalesOrderDetail.soCode || selectedSalesOrderDetail.bookingCode}
                  </h4>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingBookingData({ ...selectedSalesOrderDetail })}
                    className="px-2.5 py-1.5 text-[11px] font-medium bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg inline-flex items-center gap-1"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit Form</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSalesOrderDetail(null)}
                    className="p-1.5 text-stone-400 hover:text-stone-900 rounded-lg hover:bg-stone-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 p-3.5 bg-stone-50 rounded-xl border border-stone-200/80">
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">Kode Client</span>
                  <span className="font-mono font-semibold text-stone-900">
                    {selectedSalesOrderDetail.clientCode || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">Kategori</span>
                  <span className="font-semibold text-stone-900">
                    {getBookingCategoryLabel(soCat)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">Nama</span>
                  <span className="font-semibold text-stone-900">
                    {selectedSalesOrderDetail.clientName}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">Nama Pasangan</span>
                  <span className="text-stone-800">
                    {selectedSalesOrderDetail.partnerName || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">Nama Orang Tua / Wali</span>
                  <span className="text-stone-800">
                    {selectedSalesOrderDetail.parentsName || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">No. Telepon &amp; Media Sosial</span>
                  <span className="text-stone-800 block">+{selectedSalesOrderDetail.clientPhone}</span>
                  {selectedSalesOrderDetail.socialMediaHandle && (
                    <span className="text-[11px] text-stone-500">{selectedSalesOrderDetail.socialMediaHandle}</span>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-b border-stone-100 py-3">
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Paket Layanan</span>
                  <span className="font-semibold text-stone-900 text-right">{selectedSalesOrderDetail.serviceName}</span>
                </div>
                {(soCat === 'decor' || soCat === 'both') && (
                  <>
                    <div className="flex justify-between gap-2">
                      <span className="text-stone-500">Jenis Acara Dekorasi</span>
                      <span className="font-medium text-stone-900">
                        {selectedSalesOrderDetail.decorEventType || '-'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-stone-500">Lebar Area Dekorasi Pelaminan</span>
                      <span className="font-medium text-stone-900">
                        {selectedSalesOrderDetail.decorWidthMeters ? `${selectedSalesOrderDetail.decorWidthMeters} meter` : '-'}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Hari dan Tanggal Acara</span>
                  <span className="text-stone-800">
                    {formatIndonesianDate(selectedSalesOrderDetail.eventDate)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Waktu Akad &amp; Kedatangan Tim</span>
                  <span className="text-stone-800">
                    Akad {selectedSalesOrderDetail.akadTime || '-'} WIB · Kedatangan Tim {selectedSalesOrderDetail.eventTime} WIB
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Layanan Rias Tambahan</span>
                  <span className="text-stone-800">{soBreak.extraMakeupCount} orang</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Alamat Lokasi Acara</span>
                  <span className="text-stone-800 text-right max-w-xs">{selectedSalesOrderDetail.eventLocation}</span>
                </div>
                {soCat === 'both' && (
                  <div className="flex justify-between gap-2 text-[11px] text-stone-600 pt-1">
                    <span>Rincian Kategori</span>
                    <span className="tabular-nums">
                      Decor {formatRupiah(soBreak.decorAmount)} · Makeup {formatRupiah(soBreak.makeupAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-stone-100 font-semibold text-stone-900">
                  <span>Total Nilai Penjualan</span>
                  <span className="tabular-nums">{formatRupiah(selectedSalesOrderDetail.totalPrice)}</span>
                </div>
              </div>

              {selectedSalesOrderDetail.blCode ? (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Sudah terkonfirmasi ke Booking List:{' '}
                      <strong className="font-mono">{selectedSalesOrderDetail.blCode}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSalesOrderDetail(null);
                      setOpenMenuGroup('sales');
                      setActiveTab('bookings');
                    }}
                    className="text-emerald-900 font-semibold hover:underline"
                  >
                    Buka BL &rarr;
                  </button>
                </div>
              ) : (
                <div className="pt-1 flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => handleConfirmSOToBookingList(selectedSalesOrderDetail)}
                    className="flex-1 py-2.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Konfirmasi ke Booking List (Buat Kode BL)</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setReminderModalBooking(selectedSalesOrderDetail);
                    setSelectedReminderType(
                      selectedSalesOrderDetail.blCode ? 'order_confirmed' : 'order_created'
                    );
                    setReminderDispatchStatus('');
                  }}
                  className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-medium inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Kirim Pesan WA</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSalesOrderDetail(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* DETAIL BOOKING LIST (BL) MODAL */}
      {selectedBookingListDetail && (() => {
        const blCat = resolveBookingCategory(selectedBookingListDetail);
        const blBreak = getBookingCategoryBreakdown(selectedBookingListDetail);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 border border-stone-200 shadow-2xl space-y-4 text-xs my-auto">
              <div className="flex items-start justify-between pb-3 border-b border-stone-200">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-bold text-stone-600 block">
                    Detail Booking List · {getBookingCategoryLabel(blCat)}
                  </span>
                  <h4 className="font-serif text-xl font-normal text-stone-900 mt-0.5">
                    {selectedBookingListDetail.blCode}
                  </h4>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Kode Client: <span className="font-mono font-semibold text-stone-800">{selectedBookingListDetail.clientCode}</span>
                    {selectedBookingListDetail.soCode && (
                      <>
                        <span className="mx-1.5">·</span>
                        Kode SO: <span className="font-mono font-semibold text-stone-800">{selectedBookingListDetail.soCode}</span>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingBookingData({ ...selectedBookingListDetail })}
                    className="px-2.5 py-1.5 text-[11px] font-medium bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg inline-flex items-center gap-1"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit Form</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBookingListDetail(null)}
                    className="p-1.5 text-stone-400 hover:text-stone-900 rounded-lg hover:bg-stone-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-stone-50 rounded-xl border border-stone-200/80">
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">Klien, Pasangan &amp; Ortu</span>
                  <span className="font-semibold text-stone-900 block">
                    {selectedBookingListDetail.clientName}
                    {selectedBookingListDetail.partnerName ? ` & ${selectedBookingListDetail.partnerName}` : ''}
                  </span>
                  {selectedBookingListDetail.parentsName && (
                    <span className="text-stone-600 block">Ortu: {selectedBookingListDetail.parentsName}</span>
                  )}
                  <a
                    href={`https://wa.me/${selectedBookingListDetail.clientPhone}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-700 hover:underline block"
                  >
                    +{selectedBookingListDetail.clientPhone}
                  </a>
                  {selectedBookingListDetail.socialMediaHandle && (
                    <span className="text-[11px] text-stone-500 block">
                      Media Sosial: {selectedBookingListDetail.socialMediaHandle}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 uppercase block">Jadwal, Waktu Akad &amp; Lokasi Acara</span>
                  <span className="font-semibold text-stone-900 block">
                    {formatIndonesianDate(selectedBookingListDetail.eventDate)}
                  </span>
                  <span className="text-stone-700 block">
                    {selectedBookingListDetail.akadTime ? `Akad Nikah: ${selectedBookingListDetail.akadTime} WIB · ` : ''}
                    Kedatangan Tim: {selectedBookingListDetail.eventTime} WIB
                  </span>
                  <span className="text-stone-600 block">{selectedBookingListDetail.eventLocation}</span>
                </div>
              </div>

              <div className="p-3.5 bg-white rounded-xl border border-stone-200 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Kategori &amp; Paket</span>
                  <span className="font-semibold text-stone-900 text-right">
                    {getBookingCategoryLabel(blCat)} · {selectedBookingListDetail.serviceName}
                  </span>
                </div>
                {(blCat === 'decor' || blCat === 'both') && (
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Dekorasi &amp; Lebar</span>
                    <span className="font-medium text-stone-900">
                      {selectedBookingListDetail.decorEventType || '-'}
                      {selectedBookingListDetail.decorWidthMeters ? ` · ${selectedBookingListDetail.decorWidthMeters} meter` : ''}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Layanan Rias Tambahan</span>
                  <span className="text-stone-900">{blBreak.extraMakeupCount} orang</span>
                </div>
                {blCat === 'both' && (
                  <div className="flex justify-between gap-2 text-[11px] text-stone-600">
                    <span>Rincian Kategori</span>
                    <span className="tabular-nums">
                      Decor {formatRupiah(blBreak.decorAmount)} · Makeup {formatRupiah(blBreak.makeupAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-stone-500">Total Nilai Penjualan (Netto)</span>
                  <span className="font-semibold text-stone-900 tabular-nums">
                    {formatRupiah(selectedBookingListDetail.totalPrice)}
                  </span>
                </div>

                <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-stone-500">
                    Status Jadwal Booking List
                  </span>

                  <select
                    value={selectedBookingListDetail.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as Booking['status'];
                      onUpdateBookingStatus(selectedBookingListDetail.id, nextStatus);
                      setSelectedBookingListDetail({ ...selectedBookingListDetail, status: nextStatus });
                    }}
                    className="px-2 py-1 text-xs border border-stone-200 rounded-md bg-stone-50 text-stone-800"
                  >
                    <option value="confirmed">Terkonfirmasi</option>
                    <option value="reminder_sent">Reminder Terkirim</option>
                    <option value="completed">Acara Selesai</option>
                    <option value="cancelled">Dibatalkan</option>
                  </select>
                </div>
              </div>

              {/* Operational Quick Tools */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedRundownBooking(selectedBookingListDetail)}
                  className="px-3 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Atur Rundown Hari-H</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReminderModalBooking(selectedBookingListDetail);
                    setSelectedReminderType('reminder_h3');
                    setReminderDispatchStatus('');
                  }}
                  className="px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Kirim Pengingat WA</span>
                </button>
              </div>

              {/* Invoice Generation / Confirmation Action */}
              {selectedBookingListDetail.inCode ? (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Invoice telah terbit:{' '}
                      <strong className="font-mono">{selectedBookingListDetail.inCode}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedInvoiceBooking(selectedBookingListDetail)}
                      className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium inline-flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Faktur</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleConfirmBookingToInvoice(selectedBookingListDetail)}
                  className="w-full py-2.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                >
                  <FileText className="w-4 h-4 text-stone-900" />
                  <span>Konfirmasi &amp; Buat Invoice (Terbitkan Kode IN)</span>
                </button>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedBookingListDetail(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* EDIT BOOKING / KATEGORI DECOR & MAKEUP MODAL */}
      {editingBookingData && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-stone-200 shadow-2xl space-y-4 text-xs my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200">
              <div>
                <h4 className="font-serif text-xl font-normal text-stone-900">Edit Data Formulir Penjualan</h4>
                <p className="text-[11px] text-stone-500">
                  Sesuaikan kategori (Decor / Makeup / Decor &amp; Makeup) dan kelengkapan data.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBookingData(null)}
                className="p-1.5 text-stone-400 hover:text-stone-900 rounded-lg hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cat = resolveBookingCategory(editingBookingData);
                const extraCount = Math.max(0, editingBookingData.additionalMakeupCount ?? 0);
                const decorAmt = cat === 'makeup' ? 0 : Math.max(0, editingBookingData.decorPrice || 0);
                const makeupAmt = cat === 'decor' ? 0 : Math.max(0, editingBookingData.makeupPrice || 0);
                const extraAmt = extraCount * EXTRA_MAKEUP_FEE_PER_PERSON;
                const recomputedTotal =
                  decorAmt + makeupAmt > 0
                    ? Math.max(0, decorAmt + makeupAmt + extraAmt - (editingBookingData.discount || 0))
                    : editingBookingData.totalPrice;

                const finalUpdated: Booking = {
                  ...editingBookingData,
                  bookingCategory: cat,
                  decorPrice: decorAmt,
                  makeupPrice: makeupAmt,
                  additionalMakeupCount: extraCount,
                  guestCount: (cat === 'decor' ? 0 : 1) + extraCount || 1,
                  totalPrice: recomputedTotal,
                  subtotalPrice: recomputedTotal + (editingBookingData.discount || 0),
                };

                if (onUpdateBooking) {
                  onUpdateBooking(finalUpdated);
                }
                if (selectedSalesOrderDetail?.id === finalUpdated.id) {
                  setSelectedSalesOrderDetail(finalUpdated);
                }
                if (selectedBookingListDetail?.id === finalUpdated.id) {
                  setSelectedBookingListDetail(finalUpdated);
                }
                setEditingBookingData(null);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Kategori</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['decor', 'makeup', 'both'] as BookingCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setEditingBookingData((prev) =>
                          prev ? { ...prev, bookingCategory: cat } : null
                        )
                      }
                      className={`py-2 px-2 rounded-lg border font-medium ${
                        resolveBookingCategory(editingBookingData) === cat
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {getBookingCategoryLabel(cat)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Jenis Acara Dekorasi</label>
                  <input
                    type="text"
                    value={editingBookingData.decorEventType || ''}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, decorEventType: e.target.value })
                    }
                    placeholder="Pernikahan / Lamaran / Syukuran"
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Lebar Area Dekorasi Pelaminan (Meter)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={editingBookingData.decorWidthMeters ?? ''}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        decorWidthMeters: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Nama Lengkap Calon Pengantin *</label>
                  <input
                    type="text"
                    required
                    value={editingBookingData.clientName}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, clientName: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Nama Calon Pasangan</label>
                  <input
                    type="text"
                    value={editingBookingData.partnerName || ''}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, partnerName: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Nama Orang Tua / Wali Pengantin</label>
                <input
                  type="text"
                  value={editingBookingData.parentsName || ''}
                  onChange={(e) =>
                    setEditingBookingData({ ...editingBookingData, parentsName: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Alamat Lengkap Lokasi Acara *</label>
                <input
                  type="text"
                  required
                  value={editingBookingData.eventLocation}
                  onChange={(e) =>
                    setEditingBookingData({ ...editingBookingData, eventLocation: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Hari &amp; Tanggal Acara</label>
                  <input
                    type="date"
                    required
                    value={editingBookingData.eventDate}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, eventDate: e.target.value })
                    }
                    className="w-full px-2.5 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Waktu Akad Nikah</label>
                  <input
                    type="time"
                    value={editingBookingData.akadTime || ''}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, akadTime: e.target.value })
                    }
                    className="w-full px-2.5 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Layanan Rias Tambahan</label>
                  <input
                    type="number"
                    min="0"
                    value={editingBookingData.additionalMakeupCount ?? 0}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        additionalMakeupCount: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-2.5 py-2 border border-stone-200 rounded-lg text-stone-900 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Nomor Telepon / WhatsApp Aktif *</label>
                  <input
                    type="text"
                    required
                    value={editingBookingData.clientPhone}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, clientPhone: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Akun Media Sosial</label>
                  <input
                    type="text"
                    value={editingBookingData.socialMediaHandle || ''}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        socialMediaHandle: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Biaya Layanan Dekorasi (IDR)</label>
                  <input
                    type="number"
                    min="0"
                    step="50000"
                    value={editingBookingData.decorPrice ?? 0}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        decorPrice: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Biaya Paket Tata Rias (IDR)</label>
                  <input
                    type="number"
                    min="0"
                    step="50000"
                    value={editingBookingData.makeupPrice ?? 0}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        makeupPrice: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-stone-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBookingData(null)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE INVOICE FROM CONFIRMED BOOKING LIST MODAL */}
      {createInvoiceModalOpen && (() => {
        const eligibleBookings = bookings.filter(
          (b) => Boolean(b.blCode) && !b.inCode && b.status !== 'cancelled'
        );
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-stone-200 shadow-2xl space-y-4 text-xs my-auto">
              <div className="flex items-start justify-between pb-3 border-b border-stone-200">
                <div>
                  <h4 className="font-serif text-xl font-normal text-stone-900">
                    Pembuatan Invoice dari Booking List
                  </h4>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Pilih data Booking List (BL) terkonfirmasi untuk menerbitkan Invoice resmi (Kode IN).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateInvoiceModalOpen(false)}
                  className="p-1.5 text-stone-400 hover:text-stone-900 rounded-lg hover:bg-stone-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="divide-y divide-stone-100 max-h-80 overflow-y-auto">
                {eligibleBookings.map((b) => (
                  <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-stone-900">{b.blCode}</span>
                      <span className="mx-1.5 text-stone-300">·</span>
                      <span className="font-mono text-stone-500">{b.clientCode}</span>
                      <p className="font-semibold text-stone-900 mt-0.5">{b.clientName}</p>
                      <p className="text-stone-500">
                        {b.serviceName} · {formatRupiah(b.totalPrice)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleConfirmBookingToInvoice(b);
                        setCreateInvoiceModalOpen(false);
                      }}
                      className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium whitespace-nowrap"
                    >
                      Terbitkan IN
                    </button>
                  </div>
                ))}
                {eligibleBookings.length === 0 && (
                  <p className="py-6 text-center text-stone-500">
                    Semua Booking List terkonfirmasi sudah memiliki Invoice.
                  </p>
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setCreateInvoiceModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* BOUTIQUE INVOICE & KWITANSI MODAL */}
      <InvoiceModal
        isOpen={Boolean(selectedInvoiceBooking)}
        onClose={() => setSelectedInvoiceBooking(null)}
        booking={selectedInvoiceBooking}
        profile={profile}
        canEdit={!isClientRole}
        onUpdateBooking={(updated) => {
          if (onUpdateBooking) {
            onUpdateBooking(updated);
          }
          setSelectedInvoiceBooking(updated);
        }}
      />

      {/* RUNDOWN & RUN-OF-SHOW TIMELINE MODAL */}
      <RundownModal
        isOpen={Boolean(selectedRundownBooking)}
        onClose={() => setSelectedRundownBooking(null)}
        booking={selectedRundownBooking}
        profile={profile}
        canEdit={!isClientRole}
        onSaveRundown={handleSaveRundown}
      />

      {/* BUKTI TRANSFER IMAGE VIEWER MODAL */}
      {viewingReceiptUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
          <div className="relative max-w-lg w-full bg-white rounded-2xl p-4 border border-stone-200 shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-stone-200">
              <span className="font-semibold text-xs text-stone-800">Foto Bukti Transfer Klien</span>
              <button
                type="button"
                onClick={() => setViewingReceiptUrl(null)}
                className="p-1 text-stone-400 hover:text-stone-900 rounded-lg hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto rounded-lg bg-stone-100 flex items-center justify-center p-2">
              <img
                src={viewingReceiptUrl}
                alt="Bukti Transfer Pembayaran"
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewingReceiptUrl(null)}
                className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
