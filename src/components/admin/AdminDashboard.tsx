import React, { useState, useEffect, useRef } from 'react';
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
  PackageAddon,
  MessageTemplateKey,
  ExpenseItem,
  TenantRecord,
  GlobalDocumentTemplatesConfig,
  PlatformSeoConfig,
} from '../../types/mua';
import { INITIAL_HOMEPAGE_CONFIG } from '../../data/initialData';
import { DEFAULT_CHANGELOG_ENTRIES } from '../../data/changelogData';
import { HomepageSettingsEditor } from './HomepageSettingsEditor';
import { StudioProfileEditor } from './StudioProfileEditor';
import { UserManagementPanel } from './UserManagementPanel';
import { PaymentPanel } from './PaymentPanel';
import { ExpensesPanel } from './ExpensesPanel';
import { PromotionsPanel } from './PromotionsPanel';
import { PackageCatalogMetaPanel } from './PackageCatalogMetaPanel';
import { PackageAddonsPanel } from './PackageAddonsPanel';
import { ServiceCheckoutCatalogPanel } from './ServiceCheckoutCatalogPanel';
import { MessageTemplatesPanel } from './MessageTemplatesPanel';
import { ChangelogPanel } from './ChangelogPanel';
import { TenantManagementPanel } from './TenantManagementPanel';
import { SuperAdminResetModal } from './SuperAdminResetModal';
import { TenantSubscriptionPanel } from './TenantSubscriptionPanel';
import { GlobalServicesPanel } from './GlobalServicesPanel';
import { SubscriptionOrdersPanel } from './SubscriptionOrdersPanel';
import { SuperAdminContractsPanel } from './SuperAdminContractsPanel';
import { DocumentCustomizerPanel } from './DocumentCustomizerPanel';
import { PlatformSeoSettingsCard } from './PlatformSeoSettingsCard';
import { DashboardLoadingScreen } from './DashboardLoadingScreen';
import { NotificationBell } from './NotificationBell';
import { BookingCancelPage, ApprovalsPanel, getRefundPolicyLabel } from './CancellationPage';
import { useConfirm } from '../common/ConfirmDialog';
import { RupiahInput } from '../common/RupiahInput';
import {
  AdminFilterToolbar,
  AdminPaginationFooter,
  ADMIN_SELECT_CLS,
  matchesDateRange,
  paginateList,
  PageSizeOption,
} from './AdminFilterToolbar';
import { BookingModal, ReservationFlow } from '../BookingModal';
import { InvoiceModal } from '../InvoiceModal';
import { RundownModal } from '../RundownModal';
import { uploadMediaAsset, deleteR2MediaAsset } from '../../lib/imageUpload';
import { store, isTxVerified } from '../../lib/store';
import { formatDistanceKm } from '../../lib/wilayah';
import {
  getAuthToken,
  getAuthUser,
  hasCompletedAuthRestore,
  setAuthSession,
  clearAuthSession,
  restoreAuthSession,
  subscribeAuthSession,
  buildAuthHeaders,
  buildTenantHeaders,
  getActiveTenantId,
  setActiveTenantId,
} from '../../lib/authSession';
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
  getDynamicCategoryOptions,
  getPackageDivision,
  getPackageDivisionLabel,
  matchesDynamicCategoryFilter,
  resolveBookingCategory,
  resolveDynamicBookingCategoryLabel,
} from '../../lib/bookingCategories';
import { generateNextDocumentCode, sortBookingsNewestFirst } from '../../lib/documentCodes';
import { getTenantTimezoneAbbr } from '../../lib/timezone';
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
  AlertTriangle,
  ArrowUpRight,
  TrendingUp,
  TrendingDown,
  Activity,
  ShoppingBag,
  Sparkles,
  Filter,
  History,
  Shield,
  ShieldCheck,
  Ban,
  Palette,
  RotateCcw,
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
  onSubmitReview?: (
    rev: Omit<ClientReview, 'id' | 'createdAt' | 'isPublished'>
  ) => void | boolean | 'published' | 'moderated' | Promise<boolean | 'published' | 'moderated'>;
  onOpenOrderTracking?: (booking: Booking) => void;
  onBookingCreated?: (booking: Booking) => void | boolean | Promise<boolean>;
  onUpdateBooking?: (booking: Booking) => void;
  cashAccounts?: CashBankAccount[];
  paymentTransactions?: PaymentTransaction[];
  onAddCashAccount?: (acc: CashBankAccount) => void;
  onUpdateCashAccount?: (acc: CashBankAccount) => void;
  onDeleteCashAccount?: (id: string) => void;
  onAddPaymentTransaction?: (tx: PaymentTransaction) => void;
  onDeletePaymentTransaction?: (id: string) => void;
  promotions?: Promotion[];
  onSavePromotions?: (promos: Promotion[]) => void;
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  addons?: PackageAddon[];
  onSaveServiceCategories?: (categories: ServiceCategoryItem[]) => void;
  onSaveEventTypes?: (eventTypes: EventTypeItem[]) => void;
  onSaveAddons?: (addons: PackageAddon[]) => void;
  expenses?: ExpenseItem[];
  onAddExpense?: (exp: ExpenseItem) => void;
  onUpdateExpense?: (exp: ExpenseItem) => void;
  onDeleteExpense?: (id: string) => void;
}

type TabType =
  | 'overview'
  | 'sales-new'
  | 'sales-create'
  | 'bookings'
  | 'invoices'
  | 'promotions'
  | 'payment-bills'
  | 'payment-receive'
  | 'payment-cashbank'
  | 'payment-reports'
  | 'payment-expenses'
  | 'approvals'
  | 'schedule'
  | 'packages'
  | 'package-categories'
  | 'package-event-types'
  | 'package-addons'
  | 'portfolio'
  | 'reviews'
  | 'settings-profile'
  | 'settings-homepage'
  | 'settings-users'
  | 'settings-templates'
  | 'settings-documents'
  | 'settings-subscription'
  | 'subscription-active'
  | 'subscription-packages'
  | 'subscription-bills'
  | 'subscription-history'
  | 'subscription-contract'
  | 'settings-tenants'
  | 'super-admin-services'
  | 'super-admin-invoices'
  | 'super-admin-contracts'
  | 'super-admin-customizer'
  | 'settings-changelog'
  | 'settings'
  | 'account-security'
  | 'client-bookings'
  | 'client-reviews'
  | 'client-services';

function mapUrlToTab(slug: string): TabType | null {
  const s = slug.toLowerCase();
  if (
    s === 'penjualan-baru' ||
    s === 'sales-create' ||
    s === 'buat-so' ||
    s === 'create-so'
  ) {
    return 'sales-create';
  }
  if (s === 'penjualan' || s === 'sales' || s === 'sales-new') return 'sales-new';
  if (s === 'bookings' || s === 'pesanan') return 'bookings';
  if (s === 'invoices' || s === 'faktur') return 'invoices';
  if (s === 'promotions' || s === 'promo' || s === 'promosi') return 'promotions';
  if (s === 'tagihan' || s === 'payment-bills') return 'payment-bills';
  if (s === 'terima-pembayaran' || s === 'payment-receive') return 'payment-receive';
  if (s === 'kas-bank' || s === 'payment-cashbank') return 'payment-cashbank';
  if (s === 'pengeluaran' || s === 'expense' || s === 'expenses' || s === 'payment-expenses') return 'payment-expenses';
  if (s === 'keuangan' || s === 'finance' || s === 'payment' || s === 'payment-reports') return 'payment-reports';
  if (s === 'jadwal' || s === 'schedule') return 'schedule';
  if (s === 'paket' || s === 'packages') return 'packages';
  if (s === 'kategori-paket' || s === 'package-categories') return 'package-categories';
  if (s === 'jenis-acara' || s === 'package-event-types') return 'package-event-types';
  if (s === 'add-on' || s === 'addon' || s === 'addons' || s === 'package-addons') return 'package-addons';
  if (s === 'portofolio' || s === 'portfolio') return 'portfolio';
  if (s === 'ulasan' || s === 'reviews') return 'reviews';
  if (s === 'tenant' || s === 'tenants' || s === 'multi-domain' || s === 'settings-tenants') return 'settings-tenants';
  if (s === 'langganan' || s === 'subscriptions' || s === 'settings-subscription' || s === 'subscription-active') return 'subscription-active';
  if (s === 'upgrade-paket' || s === 'paket-layanan' || s === 'subscription-packages') return 'subscription-packages';
  if (s === 'tagihan-langganan' || s === 'subscription-bills') return 'subscription-bills';
  if (s === 'riwayat-langganan' || s === 'subscription-history') return 'subscription-history';
  if (
    s === 'kontrak-langganan' ||
    s === 'subscription-contract' ||
    s === 'tanda-tangan-owner' ||
    s === 'owner-contract' ||
    s === 'sign-contract'
  ) {
    return 'subscription-contract';
  }
  if (s === 'layanan-global' || s === 'global-services' || s === 'super-admin-services') return 'super-admin-services';
  if (s === 'invoice-langganan' || s === 'super-admin-invoices' || s === 'super-admin-subscriptions') return 'super-admin-invoices';
  if (s === 'list-kontrak' || s === 'super-admin-contracts') return 'super-admin-contracts';
  if (s === 'custom-tampilan' || s === 'customizer' || s === 'super-admin-customizer') return 'super-admin-customizer';
  if (s === 'changelog' || s === 'catatan-rilis' || s === 'settings-changelog') return 'settings-changelog';
  if (s === 'approval' || s === 'approvals' || s === 'persetujuan') return 'approvals';
  if (s === 'pengaturan' || s === 'settings-profile') return 'settings-profile';
  if (s === 'homepage-studio' || s === 'settings-homepage') return 'settings-homepage';
  if (s === 'template-pesan' || s === 'settings-templates') return 'settings-templates';
  if (s === 'tampilan-dokumen' || s === 'document-templates' || s === 'settings-documents') return 'settings-documents';
  if (s === 'manajemen-akun' || s === 'settings-users') return 'settings-users';
  if (s === 'integrasi-server' || s === 'settings') return 'settings';
  if (s === 'keamanan-akun' || s === 'account-security') return 'account-security';
  if (s === 'pilih-layanan' || s === 'services' || s === 'layanan' || s === 'client-services') return 'client-services';
  if (s === 'pesanan-saya' || s === 'client-bookings') return 'client-bookings';
  if (s === 'ulasan-saya' || s === 'client-reviews') return 'client-reviews';

  const validTabs: TabType[] = [
    'overview', 'sales-new', 'sales-create', 'bookings', 'invoices', 'promotions',
    'payment-bills', 'payment-receive', 'payment-cashbank', 'payment-reports', 'payment-expenses', 'approvals',
    'schedule', 'packages', 'package-categories', 'package-event-types', 'package-addons',
    'portfolio', 'reviews', 'settings-profile', 'settings-homepage',
    'settings-users', 'settings-templates', 'settings-documents', 'settings-subscription', 'subscription-active', 'subscription-packages', 'subscription-bills', 'subscription-history', 'subscription-contract', 'settings-tenants', 'super-admin-services', 'super-admin-invoices', 'super-admin-contracts', 'super-admin-customizer', 'settings-changelog', 'settings', 'account-security',
    'client-bookings', 'client-reviews', 'client-services'
  ];
  if (validTabs.includes(s as TabType)) {
    return s as TabType;
  }
  return null;
}

function mapTabToUrl(tab: TabType): string {
  if (tab === 'sales-new') return 'penjualan';
  if (tab === 'sales-create') return 'penjualan-baru';
  if (tab === 'bookings') return 'pesanan';
  if (tab === 'invoices') return 'faktur';
  if (tab === 'promotions') return 'promosi';
  if (tab === 'payment-bills') return 'tagihan';
  if (tab === 'payment-receive') return 'terima-pembayaran';
  if (tab === 'payment-cashbank') return 'kas-bank';
  if (tab === 'payment-reports') return 'keuangan';
  if (tab === 'payment-expenses') return 'pengeluaran';
  if (tab === 'schedule') return 'jadwal';
  if (tab === 'packages') return 'paket';
  if (tab === 'package-categories') return 'kategori-paket';
  if (tab === 'package-event-types') return 'jenis-acara';
  if (tab === 'package-addons') return 'add-on';
  if (tab === 'portfolio') return 'portofolio';
  if (tab === 'reviews') return 'ulasan';
  if (tab === 'settings-changelog') return 'changelog';
  if (tab === 'settings-profile') return 'pengaturan';
  if (tab === 'settings-homepage') return 'homepage-studio';
  if (tab === 'settings-templates') return 'template-pesan';
  if (tab === 'settings-documents') return 'tampilan-dokumen';
  if (tab === 'settings-users') return 'manajemen-akun';
  if (tab === 'settings') return 'integrasi-server';
  if (tab === 'account-security') return 'keamanan-akun';
  if (tab === 'settings-subscription' || tab === 'subscription-active') return 'langganan';
  if (tab === 'subscription-packages') return 'upgrade-paket';
  if (tab === 'subscription-bills') return 'tagihan-langganan';
  if (tab === 'subscription-history') return 'riwayat-langganan';
  if (tab === 'subscription-contract') return 'kontrak-langganan';
  if (tab === 'super-admin-contracts') return 'list-kontrak';
  if (tab === 'super-admin-customizer') return 'custom-tampilan';
  if (tab === 'client-services') return 'pilih-layanan';
  if (tab === 'client-bookings') return 'pesanan-saya';
  if (tab === 'client-reviews') return 'ulasan-saya';
  return tab;
}

function getMenuGroupForTab(
  tab: TabType,
  role?: UserRole
): 'sales' | 'payment' | 'packages' | 'subscription' | 'setting' | 'superAdmin' | null {
  if (tab === 'settings-users' && role === 'Owner') {
    return 'setting';
  }
  if (
    tab === 'settings-tenants' ||
    tab === 'super-admin-services' ||
    tab === 'super-admin-invoices' ||
    tab === 'super-admin-contracts' ||
    tab === 'super-admin-customizer' ||
    tab === 'settings-users' ||
    tab === 'settings'
  ) {
    return 'superAdmin';
  }
  if (
    tab === 'sales-new' ||
    tab === 'sales-create' ||
    tab === 'bookings' ||
    tab === 'invoices' ||
    tab === 'promotions'
  ) {
    return 'sales';
  }
  if (
    tab === 'payment-bills' ||
    tab === 'payment-receive' ||
    tab === 'payment-cashbank' ||
    tab === 'payment-expenses' ||
    tab === 'payment-reports'
  ) {
    return 'payment';
  }
  if (
    tab === 'packages' ||
    tab === 'package-categories' ||
    tab === 'package-event-types' ||
    tab === 'package-addons'
  ) {
    return 'packages';
  }
  if (
    tab === 'settings-subscription' ||
    tab === 'subscription-active' ||
    tab === 'subscription-packages' ||
    tab === 'subscription-bills' ||
    tab === 'subscription-history' ||
    tab === 'subscription-contract'
  ) {
    return 'subscription';
  }
  if (
    tab === 'settings-profile' ||
    tab === 'settings-homepage' ||
    tab === 'settings-templates' ||
    tab === 'settings-documents' ||
    tab === 'account-security'
  ) {
    return 'setting';
  }
  return null;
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

// Auth state now lives strictly in runtime memory + HttpOnly server cookie (zero localStorage/sessionStorage)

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
  onOpenOrderTracking,
  onBookingCreated,
  onUpdateBooking,
  cashAccounts = [],
  paymentTransactions = [],
  onAddCashAccount,
  onUpdateCashAccount,
  onDeleteCashAccount,
  onAddPaymentTransaction,
  onDeletePaymentTransaction,
  promotions = [],
  onSavePromotions,
  serviceCategories = [],
  eventTypes = [],
  addons = [],
  onSaveServiceCategories,
  onSaveEventTypes,
  onSaveAddons,
  expenses = [],
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
}) => {
  // Authentication State in memory + restored from HttpOnly server cookie via /api/auth/me
  const confirm = useConfirm();
  const [authToken, setAuthToken] = useState<string | null>(() => getAuthToken());
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => getAuthUser());
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(
    () => !hasCompletedAuthRestore() && !(getAuthUser() && getAuthToken())
  );
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [loginIdentifier, setLoginIdentifier] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [registerName, setRegisterName] = useState<string>('');
  const [registerUsername, setRegisterUsername] = useState<string>('');
  const [registerEmail, setRegisterEmail] = useState<string>('');
  const [registerWhatsapp, setRegisterWhatsapp] = useState<string>('');
  const [registerPassword, setRegisterPassword] = useState<string>('');
  const [forgotStep, setForgotStep] = useState<'request' | 'verify' | 'reset'>('request');
  const [forgotIdentifier, setForgotIdentifier] = useState<string>('');
  const [forgotOtp, setForgotOtp] = useState<string>('');
  const [forgotResetToken, setForgotResetToken] = useState<string>('');
  const [forgotNewPassword, setForgotNewPassword] = useState<string>('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState<string>('');
  const [forgotCooldown, setForgotCooldown] = useState<number>(0);
  const [authNotice, setAuthNotice] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState<boolean>(false);
  const [isOwnerSignLink] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.toLowerCase();
    const q = new URLSearchParams(window.location.search);
    return (
      p.includes('tanda-tangan-owner') ||
      p.includes('owner-contract') ||
      q.get('mode') === 'sign'
    );
  });
  const [dismissOwnerLinkNotice, setDismissOwnerLinkNotice] = useState<boolean>(false);
  const [isSyncingDb, setIsSyncingDb] = useState<boolean>(false);
  const [dbSyncStatus, setDbSyncStatus] = useState(() => store.getSyncStatus());

  // Invoicing, Rundown, Detail & Receipt States
  const [selectedInvoiceBooking, setSelectedInvoiceBooking] = useState<Booking | null>(null);
  const [selectedRundownBooking, setSelectedRundownBooking] = useState<Booking | null>(null);
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null);
  const [selectedSalesOrderDetail, setSelectedSalesOrderDetail] = useState<Booking | null>(null);
  const [selectedBookingListDetail, setSelectedBookingListDetail] = useState<Booking | null>(null);
  const [selectedInvoiceDetail, setSelectedInvoiceDetail] = useState<Booking | null>(null);
  const [cancellingBooking, setCancellingBooking] = useState<Booking | null>(null);
  const [editingBookingData, setEditingBookingData] = useState<Booking | null>(null);
  const [createInvoiceModalOpen, setCreateInvoiceModalOpen] = useState<boolean>(false);
  const [globalDocumentTemplates, setGlobalDocumentTemplates] =
    useState<GlobalDocumentTemplatesConfig>(() => store.getGlobalDocumentTemplates());
  const [platformSeo, setPlatformSeo] = useState<PlatformSeoConfig>(() =>
    store.getPlatformSeo()
  );

  const handleConfirmSOToBookingList = (booking: Booking) => {
    const nowIso = new Date().toISOString();
    const tCode = store.getTenant()?.tenantCode;
    const blCode = booking.blCode || generateNextDocumentCode('BL', bookings, nowIso, undefined, tCode);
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
            snippet: `Notifikasi pesanan terkonfirmasi (${blCode}) terkirim otomatis via WhatsApp`,
          });
        }
      });
    }
  };

  const handleConfirmSOToInvoice = (booking: Booking) => {
    const nowIso = new Date().toISOString();
    const tCode = store.getTenant()?.tenantCode;
    const inCode = booking.inCode || generateNextDocumentCode('IN', bookings, nowIso, undefined, tCode);
    const updated: Booking = {
      ...booking,
      inCode,
      inCreatedAt: booking.inCreatedAt || nowIso,
    };
    if (onUpdateBooking) {
      onUpdateBooking(updated);
    }
    setSelectedSalesOrderDetail((prev) => (prev?.id === updated.id ? updated : prev));
    setSelectedInvoiceDetail((prev) => (prev?.id === updated.id ? updated : prev));
  };

  const handleConfirmBookingToInvoice = (booking: Booking) => {
    const nowIso = new Date().toISOString();
    const tCode = store.getTenant()?.tenantCode;
    const blCode = booking.blCode || generateNextDocumentCode('BL', bookings, nowIso, undefined, tCode);
    const inCode = booking.inCode || generateNextDocumentCode('IN', bookings, nowIso, undefined, tCode);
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
    setSelectedInvoiceDetail((prev) => (prev?.id === updated.id ? updated : prev));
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

  // Restore session from server HttpOnly cookie on mount & subscribe to in-memory auth updates
  useEffect(() => {
    let isCancelled = false;

    const unsubscribe = subscribeAuthSession(() => {
      if (isCancelled) return;
      setAuthToken(getAuthToken());
      setCurrentUser(getAuthUser());
    });

    restoreAuthSession().then((user) => {
      if (isCancelled) return;
      if (user) {
        const tok = getAuthToken();
        setAuthToken(tok);
        setCurrentUser(user);
        store.hydrateFromServer(tok, true);
      } else {
        setAuthToken(null);
        setCurrentUser(null);
      }
      setIsCheckingSession(false);
    });

    const handleStoreSync = () => {
      if (isCancelled) return;
      setDbSyncStatus({ ...store.getSyncStatus() });
      setGlobalDocumentTemplates(store.getGlobalDocumentTemplates());
      setPlatformSeo({ ...store.getPlatformSeo() });
      const resolvedId = store.getTenant()?.id;
      if (resolvedId && !getActiveTenantId()) {
        setActiveTenantIdState(resolvedId);
      }
    };
    window.addEventListener('aura_storage_updated', handleStoreSync);

    return () => {
      isCancelled = true;
      unsubscribe();
      window.removeEventListener('aura_storage_updated', handleStoreSync);
    };
  }, []);

  // Active Tab & Setting Dropdown state (auto-select Client view if user is client)
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    const initialUser = getAuthUser();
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

  const isPopStateNavRef = useRef(false);
  const hasSyncedInitialUrlRef = useRef(false);
  const pendingBookingDetailRef = useRef<Booking | null>(null);
  const pendingSalesOrderDetailRef = useRef<Booking | null>(null);
  const [openMenuGroup, setOpenMenuGroup] = useState<'sales' | 'payment' | 'packages' | 'subscription' | 'setting' | 'superAdmin' | null>(() =>
    getMenuGroupForTab(activeTab, currentUser?.role)
  );

  // Sync URL with authentication state & activeTab without breaking browser Back/Forward
  useEffect(() => {
    if (isCheckingSession) return;

    if (!currentUser) {
      const loginPath = '/auth/login';
      const currentNorm = window.location.pathname.replace(/\/+$/, '') || '/';
      if (currentNorm !== loginPath || window.location.hash) {
        try {
          window.history.replaceState({ view: 'login' }, '', `${loginPath}${window.location.search || ''}`);
        } catch {
          // ignore
        }
      }
      hasSyncedInitialUrlRef.current = false;
      return;
    }

    const keepOwnerSignUrl =
      activeTab === 'subscription-contract' &&
      typeof window !== 'undefined' &&
      (window.location.pathname.toLowerCase().includes('tanda-tangan-owner') ||
        window.location.pathname.toLowerCase().includes('owner-contract'));
    const tabSlug = keepOwnerSignUrl ? 'tanda-tangan-owner' : mapTabToUrl(activeTab);
    const targetPath = tabSlug === 'overview' ? '/dashboard/' : `/dashboard/${tabSlug}`;
    const currentNorm = window.location.pathname.replace(/\/+$/, '') || '/';
    const targetNorm = targetPath.replace(/\/+$/, '') || '/';
    const targetFull = `${targetPath}${window.location.search || ''}`;

    if (isPopStateNavRef.current) {
      isPopStateNavRef.current = false;
    } else if (!hasSyncedInitialUrlRef.current) {
      hasSyncedInitialUrlRef.current = true;
      try {
        window.history.replaceState({ tab: activeTab }, '', targetFull);
      } catch {
        // ignore
      }
    } else if (currentNorm !== targetNorm) {
      try {
        window.history.pushState({ tab: activeTab }, '', targetFull);
      } catch {
        // ignore
      }
    }

    setOpenMenuGroup(getMenuGroupForTab(activeTab, currentUser?.role));
    setTablePage(1);
    setTableDateFrom('');
    setTableDateTo('');
    const nextSalesDetail = activeTab === 'sales-new' ? pendingSalesOrderDetailRef.current : null;
    const nextBookingDetail = activeTab === 'bookings' ? pendingBookingDetailRef.current : null;
    pendingSalesOrderDetailRef.current = null;
    pendingBookingDetailRef.current = null;
    setSelectedSalesOrderDetail(nextSalesDetail);
    setSelectedBookingListDetail(nextBookingDetail);
    setSelectedInvoiceDetail(null);
    setCancellingBooking(null);
  }, [activeTab, currentUser, isCheckingSession]);

  // Listen to browser Back/Forward (popstate) and hashchange so menu follows URL history
  useEffect(() => {
    const handleHistoryNavigation = (event: PopStateEvent) => {
      if (!currentUser) return;
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      const stillInDashboard =
        path.startsWith('/dashboard') ||
        path.startsWith('/admin') ||
        hash.startsWith('#/dashboard') ||
        hash === '#dashboard' ||
        hash.startsWith('#/admin') ||
        hash === '#admin';
      if (!stillInDashboard) return;

      const stateTab =
        event.state && typeof event.state.tab === 'string'
          ? mapUrlToTab(event.state.tab)
          : null;
      const urlTab = mapUrlToTab(getDashboardSubTab());
      const nextTab: TabType = stateTab || urlTab || 'overview';

      isPopStateNavRef.current = true;
      setActiveTab((prev) => {
        if (prev === nextTab) {
          isPopStateNavRef.current = false;
          setOpenMenuGroup(getMenuGroupForTab(nextTab, currentUser?.role));
          return prev;
        }
        return nextTab;
      });
    };

    const handleHashNavigation = () => {
      const hash = window.location.hash.toLowerCase();
      if (!hash.startsWith('#/dashboard') && !hash.startsWith('#/admin')) return;
      const urlTab = mapUrlToTab(getDashboardSubTab()) || 'overview';
      isPopStateNavRef.current = true;
      setActiveTab((prev) => {
        if (prev === urlTab) {
          isPopStateNavRef.current = false;
          setOpenMenuGroup(getMenuGroupForTab(urlTab, currentUser?.role));
          return prev;
        }
        return urlTab;
      });
    };

    window.addEventListener('popstate', handleHistoryNavigation);
    window.addEventListener('hashchange', handleHashNavigation);
    return () => {
      window.removeEventListener('popstate', handleHistoryNavigation);
      window.removeEventListener('hashchange', handleHashNavigation);
    };
  }, []);
  const salesDropdownOpen = openMenuGroup === 'sales';
  const paymentDropdownOpen = openMenuGroup === 'payment';
  const packagesDropdownOpen = openMenuGroup === 'packages';
  const subscriptionDropdownOpen = openMenuGroup === 'subscription';
  const settingDropdownOpen = openMenuGroup === 'setting';
  const superAdminDropdownOpen = openMenuGroup === 'superAdmin';
  const [profileDropdownOpen, setProfileDropdownOpen] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  // Search & Filter state for Sales Orders, Booking List & Invoices
  const [bookingFilterStatus, setBookingFilterStatus] = useState<string>('all');
  const [salesCategoryFilter, setSalesCategoryFilter] = useState<string>('all');
  const [invoiceCategoryFilter, setInvoiceCategoryFilter] = useState<string>('all');
  const [bookingSearch, setBookingSearch] = useState<string>('');
  const [soSearch, setSoSearch] = useState<string>('');
  const [invoiceSearch, setInvoiceSearch] = useState<string>('');
  const [globalSearchInput, setGlobalSearchInput] = useState<string>('');
  const globalSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleGlobalSearchShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        globalSearchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === globalSearchInputRef.current) {
        globalSearchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleGlobalSearchShortcut);
    return () => window.removeEventListener('keydown', handleGlobalSearchShortcut);
  }, []);
  const [packageDivisionFilter, setPackageDivisionFilter] = useState<string>('all');
  const [packageEventFilter, setPackageEventFilter] = useState<string>('all');
  const [packageSearch, setPackageSearch] = useState<string>('');
  const [reviewSearch, setReviewSearch] = useState<string>('');
  const [reviewStatusFilter, setReviewStatusFilter] = useState<'all' | 'published' | 'hidden'>('all');
  const [reviewRatingFilter, setReviewRatingFilter] = useState<string>('all');
  const [clientBookingSearch, setClientBookingSearch] = useState<string>('');
  const [clientBookingStatusFilter, setClientBookingStatusFilter] = useState<string>('all');
  const [tableDateFrom, setTableDateFrom] = useState<string>('');
  const [tableDateTo, setTableDateTo] = useState<string>('');
  const [tablePageSize, setTablePageSize] = useState<PageSizeOption>(10);
  const [tablePage, setTablePage] = useState<number>(1);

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
  const [pkgPrice, setPkgPrice] = useState<number | ''>('');
  const [pkgDpMode, setPkgDpMode] = useState<'default' | 'percent' | 'nominal'>('default');
  const [pkgDpPercent, setPkgDpPercent] = useState<number | ''>(10);
  const [pkgDownPaymentMin, setPkgDownPaymentMin] = useState<number | ''>('');
  const [pkgDuration, setPkgDuration] = useState<number | ''>('');
  const [pkgDescription, setPkgDescription] = useState<string>('');
  const [pkgInclusions, setPkgInclusions] = useState<string[]>(['']);
  const [pkgImage, setPkgImage] = useState<string>('');
  const [pkgUploadError, setPkgUploadError] = useState<string>('');

  // Portfolio Gallery Modal & Lightbox
  const [portfolioModalOpen, setPortfolioModalOpen] = useState<boolean>(false);
  const [portImage, setPortImage] = useState<string>('');
  const [portImages, setPortImages] = useState<string[]>([]);
  const [portUploading, setPortUploading] = useState<boolean>(false);
  const [portUploadProgress, setPortUploadProgress] = useState<string>('');
  const [portUploadError, setPortUploadError] = useState<string>('');
  const [previewPortfolioItem, setPreviewPortfolioItem] = useState<PortfolioItem | null>(null);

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
    hasProviderFonnteToken?: boolean;
    providerFonnteTokenMasked?: string;
    fonnteTokenSource?: 'tenant' | 'provider' | 'none';
    hasSupabaseUrl?: boolean;
    hasSupabaseAnonKey?: boolean;
    hasSupabaseServiceRole?: boolean;
    hasR2AccountId?: boolean;
    hasR2BucketName?: boolean;
    hasR2PublicDomain?: boolean;
    hasR2AccessKeyId?: boolean;
    hasR2SecretAccessKey?: boolean;
    hasR2Binding?: boolean;
  } | null>(null);
  const [tenantsList, setTenantsList] = useState<TenantRecord[]>([]);
  const [activeTenantIdState, setActiveTenantIdState] = useState<string>(
    () => getActiveTenantId() || store.getTenant()?.id || 'default'
  );
  const [isSwitchingTenant, setIsSwitchingTenant] = useState<boolean>(false);
  const [selectedSoIds, setSelectedSoIds] = useState<string[]>([]);
  const [selectedBlIds, setSelectedBlIds] = useState<string[]>([]);
  const [rowResetTarget, setRowResetTarget] = useState<{
    bookingIds: string[];
    contextLabel: string;
    previewCodes: string[];
  } | null>(null);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [fonnteSaveNotice, setFonnteSaveNotice] = useState<string>('');
  const [changelogSaveNotice, setChangelogSaveNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...buildTenantHeaders(),
        },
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
      setAuthSession(data.token, data.user);
      setAuthToken(data.token);
      setCurrentUser(data.user);
      await store.hydrateFromServer(data.token, true);
      if (data.user?.role === 'Client') {
        setActiveTab('client-services');
      } else if (
        (isOwnerSignLink || activeTab === 'subscription-contract') &&
        (data.user?.role === 'Owner' || data.user?.role === 'Super Admin')
      ) {
        setActiveTab('subscription-contract');
      } else {
        setActiveTab('overview');
      }
      setLoginPassword('');
    } catch {
      setAuthError('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Countdown timer for OTP resend cooldown
  useEffect(() => {
    if (forgotCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setForgotCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [forgotCooldown]);

  const resetForgotState = (prefillIdentifier = '') => {
    setForgotStep('request');
    setForgotIdentifier(prefillIdentifier);
    setForgotOtp('');
    setForgotResetToken('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setForgotCooldown(0);
    setAuthError('');
    setAuthNotice('');
  };

  // Handle Forgot Password - Step 1: Request OTP via WhatsApp (Fonnte Platform)
  const handleForgotRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const idValue = forgotIdentifier.trim();
    if (!idValue) {
      setAuthError('Masukkan email, username, atau nomor WhatsApp terdaftar.');
      return;
    }
    setAuthError('');
    setAuthNotice('');
    setIsAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password/request', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...buildTenantHeaders(),
        },
        body: JSON.stringify({ identifier: idValue }),
      });
      const rawText = await res.text();
      let data: { ok?: boolean; error?: string; message?: string; cooldownSeconds?: number } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        setAuthError(data.error || `Gagal meminta kode OTP (HTTP ${res.status}).`);
        return;
      }
      setForgotStep('verify');
      setForgotOtp('');
      setForgotCooldown(Number(data.cooldownSeconds) > 0 ? Number(data.cooldownSeconds) : 60);
      setAuthNotice(
        data.message ||
          'Jika akun terdaftar dan memiliki nomor WhatsApp aktif, kode OTP 6 digit telah dikirim. Kode berlaku 5 menit.'
      );
    } catch {
      setAuthError('Tidak dapat terhubung ke server untuk mengirim kode OTP.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Handle Forgot Password - Step 2: Verify 6-digit OTP
  const handleForgotVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = forgotOtp.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setAuthError('Masukkan 6 digit kode OTP yang diterima di WhatsApp.');
      return;
    }
    setAuthError('');
    setAuthNotice('');
    setIsAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...buildTenantHeaders(),
        },
        body: JSON.stringify({ identifier: forgotIdentifier.trim(), otp: cleanOtp }),
      });
      const rawText = await res.text();
      let data: { ok?: boolean; error?: string; resetToken?: string } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.resetToken) {
        setAuthError(data.error || `Kode OTP tidak valid (HTTP ${res.status}).`);
        return;
      }
      setForgotResetToken(data.resetToken);
      setForgotStep('reset');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setAuthNotice('OTP terverifikasi. Silakan buat kata sandi baru Anda (minimal 6 karakter).');
    } catch {
      setAuthError('Tidak dapat terhubung ke server untuk memverifikasi OTP.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Handle Forgot Password - Step 3: Set New Password
  const handleForgotResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (forgotNewPassword.length < 6) {
      setAuthError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setAuthError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setAuthError('');
    setAuthNotice('');
    setIsAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...buildTenantHeaders(),
        },
        body: JSON.stringify({
          identifier: forgotIdentifier.trim(),
          resetToken: forgotResetToken,
          newPassword: forgotNewPassword,
        }),
      });
      const rawText = await res.text();
      let data: { ok?: boolean; error?: string; message?: string } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        setAuthError(data.error || `Gagal memperbarui kata sandi (HTTP ${res.status}).`);
        return;
      }
      const savedId = forgotIdentifier.trim();
      resetForgotState('');
      setLoginIdentifier(savedId);
      setLoginPassword('');
      setAuthMode('login');
      setAuthNotice(
        data.message || 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.'
      );
    } catch {
      setAuthError('Tidak dapat terhubung ke server untuk memperbarui kata sandi.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Handle Public Client Registration
  const handleRegisterClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setIsAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...buildTenantHeaders(),
        },
        body: JSON.stringify({
          name: registerName,
          username: registerUsername,
          email: registerEmail,
          whatsapp: registerWhatsapp,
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
      setAuthSession(data.token, data.user);
      setAuthToken(data.token);
      setCurrentUser(data.user);
      await store.hydrateFromServer(data.token, true);
      setActiveTab('client-services');
      setRegisterWhatsapp('');
      setRegisterPassword('');
    } catch {
      setAuthError('Tidak dapat terhubung ke server pendaftaran.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    const ok = await confirm({
      title: 'Keluar dari Akun?',
      description: 'Anda perlu masuk kembali menggunakan email/username dan password untuk mengakses dashboard.',
      confirmLabel: 'Ya, Keluar',
      cancelLabel: 'Tidak',
      variant: 'warning',
    });
    if (!ok) return;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest', ...buildTenantHeaders() },
      });
    } catch {
      // ignore logout network error
    }
    clearAuthSession();
    setAuthToken(null);
    setCurrentUser(null);
    setActiveTab('overview');
    hasSyncedInitialUrlRef.current = false;
    setLoginPassword('');
    setAuthError('');
    try {
      window.history.replaceState(
        { view: 'login' },
        '',
        `/auth/login${window.location.search || ''}`
      );
    } catch {
      // ignore history error
    }
    setActiveTenantIdState(store.getTenant()?.id || 'default');
    await store.hydrateFromServer(null, true);
  };

  // Metrics calculation
  const totalRevenue = bookings.reduce((sum, b) => (b.status !== 'cancelled' ? sum + b.totalPrice : sum), 0);
  const totalDpCollected = bookings.reduce((sum, b) => (b.status !== 'cancelled' ? sum + b.dpPaid : sum), 0);
  const confirmedBookings = bookings.filter((b) => b.status === 'confirmed');
  const pendingBookings = bookings.filter((b) => b.status === 'pending');

  // Filter bookings
  const filteredBookings = bookings.filter((b) => {
    const matchStatus = bookingFilterStatus === 'all' || b.status === bookingFilterStatus;
    const matchCategory = matchesDynamicCategoryFilter(b, salesCategoryFilter, serviceCategories);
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
        setReminderDispatchStatus('Sesi login diperlukan untuk mengirim pesan WhatsApp otomatis.');
        return;
      }

      setIsSendingFonnte(true);
      setReminderDispatchStatus('Mengirim pesan WhatsApp otomatis...');

      const res = await sendFonnteMessage(
        authToken,
        reminderModalBooking.clientPhone,
        message
      );

      setIsSendingFonnte(false);
      if (res.status) {
        setReminderDispatchStatus(`${tplLabel} berhasil dikirim otomatis ke WhatsApp!`);
        onAddReminderLog(reminderModalBooking.id, {
          id: `log-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: selectedReminderType,
          channel: 'fonnte_api',
          recipientPhone: reminderModalBooking.clientPhone,
          recipientName: reminderModalBooking.clientName,
          status: 'delivered',
          snippet: `${tplLabel} terkirim via WhatsApp otomatis`,
        });
      } else {
        setReminderDispatchStatus(`Gagal mengirim otomatis: ${res.message}. Anda bisa membuka via WhatsApp Langsung di bawah.`);
      }
    } else {
      // Direct WhatsApp link
      const url = createDirectWhatsAppUrl(reminderModalBooking.clientPhone, message);
      window.open(url, '_blank', 'noopener,noreferrer');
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
    setFonnteStatus('Memeriksa status koneksi WhatsApp...');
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
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          autoSendConfirmation,
          autoSendReminderH3,
          autoSendReminderH1,
          messageTemplates: mergedTemplates,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFonnteStatus(data.error || 'Gagal menyimpan pengaturan otomasi WhatsApp.');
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
      setFonnteSaveNotice('Pengaturan otomasi WhatsApp berhasil disimpan.');
      setTimeout(() => setFonnteSaveNotice(''), 3000);
    } catch {
      setFonnteStatus('Gagal terhubung ke layanan aplikasi.');
    } finally {
      setFonnteBusy(false);
    }
  };

  const refreshIntegrationStatus = async () => {
    if (!authToken || !currentUser || !['Super Admin', 'Owner'].includes(currentUser.role)) {
      return;
    }
    try {
      const res = await fetch('/api/integrations/status', {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data) return;
      if (data.env) setEnvDiagnostics(data.env);
      if (data.config) {
        setSupabaseUrl(data.config.supabaseUrl || '');
        setSupabaseAnonKey(data.config.supabaseAnonKey || '');
        setSupabaseSyncEnabled(Boolean(data.config.supabaseSyncEnabled));
        setR2AccountId(data.config.r2AccountId || '');
        setR2Bucket(data.config.r2BucketName || '');
        setR2PublicDomain(data.config.r2PublicDomain || '');
        setAutoSendConfirmation(Boolean(data.config.autoSendConfirmation));
        setAutoSendReminderH3(Boolean(data.config.autoSendReminderH3));
        setAutoSendReminderH1(Boolean(data.config.autoSendReminderH1));
        const nextHasTenant = Boolean(data.config.hasTenantFonnteToken);
        const nextMasked = String(data.config.tenantFonnteTokenMasked || '');
        const nextHasProvider = Boolean(data.config.hasProviderFonnteToken);
        const nextSource: 'tenant' | 'provider' | 'none' =
          data.config.fonnteTokenSource === 'tenant' ||
          data.config.fonnteTokenSource === 'provider'
            ? data.config.fonnteTokenSource
            : 'none';
        if (
          Boolean(settings.hasTenantFonnteToken) !== nextHasTenant ||
          String(settings.tenantFonnteTokenMasked || '') !== nextMasked ||
          Boolean(settings.hasProviderFonnteToken) !== nextHasProvider ||
          (settings.fonnteTokenSource || 'none') !== nextSource
        ) {
          onUpdateSettings({
            ...settings,
            hasTenantFonnteToken: nextHasTenant,
            tenantFonnteTokenMasked: nextMasked,
            hasProviderFonnteToken: nextHasProvider,
            fonnteTokenSource: nextSource,
          });
        }
      }
    } catch {
      // ignore network error
    }
  };

  // Load server env diagnostics when opening Settings or switching active tenant
  useEffect(() => {
    void refreshIntegrationStatus();
  }, [authToken, currentUser, activeTenantIdState]);

  // Load tenant directory when logged in as Super Admin
  useEffect(() => {
    if (!authToken || currentUser?.role !== 'Super Admin') {
      setTenantsList([]);
      return;
    }
    fetch('/api/tenants', {
      credentials: 'same-origin',
      headers: buildAuthHeaders({}, authToken),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.tenants)) {
          setTenantsList(data.tenants as TenantRecord[]);
        }
      })
      .catch(() => {});
  }, [authToken, currentUser?.role]);

  const handleSwitchTenant = async (nextTenantId: string) => {
    if (!authToken || currentUser?.role !== 'Super Admin') return;
    setIsSwitchingTenant(true);
    try {
      setActiveTenantId(nextTenantId);
      setActiveTenantIdState(nextTenantId);
      await store.hydrateFromServer(authToken, true);
      await refreshIntegrationStatus();
    } finally {
      setIsSwitchingTenant(false);
    }
  };

  // Save Supabase config to server & settings
  const handleSaveSupabase = async (nextAutoSync = supabaseSyncEnabled) => {
    if (!authToken) return;
    setSupabaseBusy(true);
    setSupabaseStatus('Menyimpan konfigurasi Supabase...');
    try {
      const res = await fetch('/api/integrations/config', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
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
      await store.hydrateFromServer(authToken, true);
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
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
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
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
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
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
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
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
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

    const numPrice = Math.max(0, Number(pkgPrice) || 0);
    const parsedDuration = pkgDuration === '' ? 0 : Number(pkgDuration);
    const numDuration = Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 0;

    let downPaymentMin = 0;
    if (pkgDpMode === 'percent') {
      const pct = Number(pkgDpPercent);
      if (Number.isFinite(pct) && pct > 0 && numPrice > 0) {
        const clampedPct = Math.min(100, Math.max(0, pct));
        downPaymentMin = Math.min(numPrice, Math.round((numPrice * clampedPct) / 100));
      }
    } else if (pkgDpMode === 'nominal') {
      const parsedDp = pkgDownPaymentMin === '' ? 0 : Math.round(Number(pkgDownPaymentMin));
      downPaymentMin =
        Number.isFinite(parsedDp) && parsedDp > 0
          ? numPrice > 0
            ? Math.min(numPrice, parsedDp)
            : parsedDp
          : 0;
    }

    if (editingPkg) {
      onUpdatePackage({
        ...editingPkg,
        name: pkgName,
        category: pkgCategory,
        serviceDivision: pkgDivision,
        price: numPrice,
        durationHours: numDuration,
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
        price: numPrice,
        durationHours: numDuration,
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
    if (portUploading) return;
    const trimmedUrl = portImage.trim();
    const urlsToAdd = Array.from(
      new Set([...portImages, ...(trimmedUrl ? [trimmedUrl] : [])].map((u) => u.trim()).filter(Boolean))
    );
    if (urlsToAdd.length === 0) {
      setPortUploadError('Silakan unggah atau masukkan minimal 1 foto terlebih dahulu.');
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    const defaultCategory =
      eventTypes.find((ev) => ev.isActive)?.id || eventTypes[0]?.id || 'wedding';
    const baseTs = Date.now();
    const newItems: PortfolioItem[] = urlsToAdd.map((url, idx) => ({
      id: `port-${baseTs}-${idx}`,
      title: '',
      category: defaultCategory,
      clientName: '',
      date: today,
      image: url,
      makeupLook: '',
      complexionType: '',
      productsUsed: [],
      description: '',
      isFeatured: true,
    }));

    if (newItems.length === 1) {
      onAddPortfolio(newItems[0]);
    } else {
      store.savePortfolio([...newItems, ...store.getPortfolio()]);
    }

    setPortfolioModalOpen(false);
    setPortImage('');
    setPortImages([]);
    setPortUploadError('');
    setPortUploadProgress('');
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

  // Wait for /api/auth/me cookie check on hard refresh before flashing login screen
  if (isCheckingSession) {
    return (
      <DashboardLoadingScreen
        studioName={profile.atelierName}
        message="Memeriksa sesi akun..."
      />
    );
  }

  // If Not Authenticated: Full Page Username/Email + Password Login & Client Registration Screen
  if (!currentUser || !authToken) {
    const currentActiveVersion =
      store.getAppVersion() ||
      (settings?.changelogs && settings.changelogs.length > 0
        ? settings.changelogs[0].version
        : DEFAULT_CHANGELOG_ENTRIES[0]?.version || 'V1.0.14');

    return (
      <div className="min-h-screen w-full bg-[#FAFAFB] flex flex-col justify-between font-sans dashboard-font selection:bg-blue-100">
        {/* Auth Page Top Header */}
        <header className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between border-b border-[#E6EBF1]">
          <div className="flex items-center gap-2.5">
            {profile.brandLogo && (
              <img
                src={profile.brandLogo}
                alt={`Logo ${profile.atelierName}`}
                className="h-8 w-auto max-w-24 object-contain shrink-0 rounded"
              />
            )}
            <span className="font-serif text-2xl text-[#262626] tracking-tight">
              {profile.atelierName}
            </span>
            <span className="text-xs uppercase tracking-widest text-[#8C8C8C] font-semibold hidden sm:inline">
              · Portal &amp; Dashboard
            </span>
          </div>

          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleBackToPublic();
            }}
            className="px-3.5 py-2 text-xs font-medium text-[#595959] hover:text-[#1677FF] bg-[#F5F5F5] hover:bg-[#E6EBF1] rounded-lg transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Beranda</span>
          </a>
        </header>

        {/* Centered Login / Register Card */}
        <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 my-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-8 shadow-lg border border-[#E6EBF1]">
            <div className="text-center mb-6">
              <div className="w-12 h-12 bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-xs">
                {authMode === 'forgot' ? (
                  <KeyRound className="w-5 h-5" />
                ) : (
                  <Lock className="w-5 h-5" />
                )}
              </div>
              <h3 className="font-sans text-2xl font-semibold tracking-tight text-[#262626]">
                {authMode === 'forgot'
                  ? 'Lupa Kata Sandi'
                  : homepageConfig?.showClientAuth === true && authMode === 'register'
                  ? 'Daftar Akun Client'
                  : 'Masuk ke Akun'}
              </h3>
              <p className="text-xs text-[#595959] mt-1.5 leading-relaxed">
                {authMode === 'forgot'
                  ? forgotStep === 'request'
                    ? 'Masukkan email, username, atau nomor WhatsApp terdaftar untuk menerima kode OTP.'
                    : forgotStep === 'verify'
                    ? 'Masukkan 6 digit kode OTP yang dikirim ke WhatsApp Anda (berlaku 5 menit).'
                    : 'Buat kata sandi baru untuk mengamankan akun Anda.'
                  : homepageConfig?.showClientAuth === true && authMode === 'register'
                  ? 'Buat akun Client untuk memantau pesanan dan membagikan ulasan.'
                  : 'Masuk menggunakan email atau username sesuai peran Anda di bisnis ini.'}
              </p>
            </div>

            {isOwnerSignLink && authMode !== 'forgot' && (
              <div className="mb-5 p-3.5 rounded-xl bg-[#E6F4FF] border border-[#91CAFF] text-xs text-[#0958D9] leading-relaxed">
                <p className="font-semibold text-[#003EB3] mb-0.5">
                  Tautan Tanda Tangan Kontrak Khusus Owner Bisnis
                </p>
                <p>
                  Silakan masuk menggunakan akun <strong>Owner</strong> bisnis Anda untuk meninjau ketentuan dan membubuhkan tanda tangan digital kontrak kerja sama.
                </p>
              </div>
            )}

            {/* Mode Switcher (hanya tampil jika pendaftaran Client diaktifkan di Pengaturan Sistem) */}
            {authMode !== 'forgot' && homepageConfig?.showClientAuth === true && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F5F5F5] rounded-xl mb-6 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                    setAuthNotice('');
                  }}
                  className={`py-2 rounded-lg transition-colors ${
                    authMode === 'login'
                      ? 'bg-white text-[#262626] shadow-xs'
                      : 'text-[#8C8C8C] hover:text-[#262626]'
                  }`}
                >
                  Masuk Akun
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError('');
                    setAuthNotice('');
                  }}
                  className={`py-2 rounded-lg transition-colors ${
                    authMode === 'register'
                      ? 'bg-white text-[#262626] shadow-xs'
                      : 'text-[#8C8C8C] hover:text-[#262626]'
                  }`}
                >
                  Daftar Client
                </button>
              </div>
            )}

            {authNotice && (
              <div className="mb-4 p-3 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] text-xs text-[#389E0D] font-medium flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-xs text-[#CF1322] font-medium">
                {authError}
              </div>
            )}

            {authMode === 'forgot' ? (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-center gap-2 text-[11px] text-[#8C8C8C]">
                  <span className={forgotStep === 'request' ? 'font-semibold text-[#1677FF]' : ''}>
                    1. Cari Akun
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={forgotStep === 'verify' ? 'font-semibold text-[#1677FF]' : ''}>
                    2. Verifikasi OTP
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={forgotStep === 'reset' ? 'font-semibold text-[#1677FF]' : ''}>
                    3. Sandi Baru
                  </span>
                </div>

                {forgotStep === 'request' && (
                  <form onSubmit={handleForgotRequestOtp} className="space-y-4">
                    <div>
                      <label className="block font-semibold text-[#595959] mb-1.5">
                        Email, Username, atau Nomor WhatsApp *
                      </label>
                      <input
                        type="text"
                        required
                        autoFocus
                        placeholder="email@domain.com / username / 0812..."
                        value={forgotIdentifier}
                        onChange={(e) => {
                          setForgotIdentifier(e.target.value);
                          setAuthError('');
                        }}
                        className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                      />
                      <p className="text-[11px] text-[#8C8C8C] mt-1.5 leading-relaxed">
                        Kode OTP 6 digit akan dikirim melalui WhatsApp ke nomor yang terdaftar di profil akun Anda.
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={isAuthSubmitting}
                      className="w-full py-2.5 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors shadow-xs disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{isAuthSubmitting ? 'Mengirim OTP...' : 'Kirim Kode OTP via WhatsApp'}</span>
                    </button>
                  </form>
                )}

                {forgotStep === 'verify' && (
                  <form onSubmit={handleForgotVerifyOtp} className="space-y-4">
                    <div>
                      <label className="block font-semibold text-[#595959] mb-1.5 text-center">
                        Masukkan Kode OTP (6 Digit)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        autoFocus
                        placeholder="••••••"
                        value={forgotOtp}
                        onChange={(e) => {
                          setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                          setAuthError('');
                        }}
                        className="w-full px-4 py-3 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626] font-mono text-xl font-bold tracking-[0.4em] text-center tabular-nums"
                      />
                      <p className="text-[11px] text-[#8C8C8C] mt-2 text-center">
                        Berlaku selama 5 menit · Akun: <strong className="text-[#595959]">{forgotIdentifier}</strong>
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={isAuthSubmitting || forgotOtp.length !== 6}
                      className="w-full py-2.5 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors shadow-xs disabled:opacity-60"
                    >
                      {isAuthSubmitting ? 'Memverifikasi OTP...' : 'Verifikasi Kode OTP'}
                    </button>
                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotStep('request');
                          setAuthError('');
                          setAuthNotice('');
                        }}
                        className="text-[#595959] hover:text-[#1677FF] font-medium"
                      >
                        Ganti Akun
                      </button>
                      <button
                        type="button"
                        disabled={forgotCooldown > 0 || isAuthSubmitting}
                        onClick={() => handleForgotRequestOtp()}
                        className="font-semibold text-[#1677FF] hover:text-[#0958D9] disabled:text-[#BFBFBF] disabled:cursor-not-allowed tabular-nums"
                      >
                        {forgotCooldown > 0 ? `Kirim ulang (${forgotCooldown}d)` : 'Kirim Ulang OTP'}
                      </button>
                    </div>
                  </form>
                )}

                {forgotStep === 'reset' && (
                  <form onSubmit={handleForgotResetPassword} className="space-y-4">
                    <div>
                      <label className="block font-semibold text-[#595959] mb-1.5">
                        Kata Sandi Baru *
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoFocus
                          placeholder="Minimal 6 karakter"
                          value={forgotNewPassword}
                          onChange={(e) => {
                            setForgotNewPassword(e.target.value);
                            setAuthError('');
                          }}
                          className="w-full px-3.5 py-2.5 pr-10 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#262626]"
                          aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block font-semibold text-[#595959] mb-1.5">
                        Konfirmasi Kata Sandi Baru *
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        placeholder="Ulangi kata sandi baru"
                        value={forgotConfirmPassword}
                        onChange={(e) => {
                          setForgotConfirmPassword(e.target.value);
                          setAuthError('');
                        }}
                        className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isAuthSubmitting}
                      className="w-full py-2.5 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors shadow-xs disabled:opacity-60"
                    >
                      {isAuthSubmitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                    </button>
                  </form>
                )}

                <div className="pt-3 border-t border-[#F0F0F0] text-center">
                  <button
                    type="button"
                    onClick={() => {
                      resetForgotState('');
                      setAuthMode('login');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#595959] hover:text-[#1677FF] transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Kembali ke Halaman Masuk</span>
                  </button>
                </div>
              </div>
            ) : !(homepageConfig?.showClientAuth === true && authMode === 'register') ? (
              <form onSubmit={handleLogin} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1.5">
                    Email atau Username
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Masukkan email atau username"
                    value={loginIdentifier}
                    onChange={(e) => {
                      setLoginIdentifier(e.target.value);
                      setAuthError('');
                    }}
                    className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-semibold text-[#595959]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        resetForgotState(loginIdentifier.trim());
                        setAuthMode('forgot');
                      }}
                      className="text-[11px] font-medium text-[#1677FF] hover:text-[#0958D9] transition-colors"
                    >
                      Lupa Kata Sandi?
                    </button>
                  </div>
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
                      className="w-full px-3.5 py-2.5 pr-10 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#262626]"
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isAuthSubmitting}
                    className="w-full py-2.5 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors shadow-xs disabled:opacity-60"
                  >
                    {isAuthSubmitting ? 'Memverifikasi...' : 'Masuk'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterClient} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Nama lengkap Anda"
                    value={registerName}
                    onChange={(e) => setRegisterName(e.target.value)}
                    className="w-full px-3.5 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Username *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="contoh: nadiaputri"
                      value={registerUsername}
                      onChange={(e) => setRegisterUsername(e.target.value)}
                      className="w-full px-3.5 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626] font-sans"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Email *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="nama@email.com"
                      value={registerEmail}
                      onChange={(e) => setRegisterEmail(e.target.value)}
                      className="w-full px-3.5 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Nomor WhatsApp Aktif *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="Contoh: 081234567890"
                    value={registerWhatsapp}
                    onChange={(e) => setRegisterWhatsapp(e.target.value)}
                    className="w-full px-3.5 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626] tabular-nums"
                  />
                  <p className="text-[11px] text-[#8C8C8C] mt-1">
                    Digunakan untuk menerima kode OTP saat lupa kata sandi.
                  </p>
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Password *
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
                    className="w-full px-3.5 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF] text-[#262626]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isAuthSubmitting}
                  className="w-full py-2.5 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors shadow-xs disabled:opacity-60 mt-2"
                >
                  {isAuthSubmitting ? 'Mendaftarkan...' : 'Buat Akun Client'}
                </button>
              </form>
            )}
          </div>

          {/* Active Version Pill Badge */}
          <div className="mt-5 flex items-center justify-center">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#E6EBF1] bg-white text-xs text-[#595959] shadow-xs transition-colors hover:bg-[#FAFAFA]">
              <Tag className="w-3.5 h-3.5 text-[#8C8C8C] shrink-0" />
              <span className="text-[#595959]">
                Versi Aktif Saat Ini:{' '}
                <strong className="font-semibold text-[#595959]">
                  {currentActiveVersion}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Quiet Footer */}
        <footer className="w-full text-center py-4 text-xs text-[#8C8C8C] border-t border-[#E6EBF1]">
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
        'sales-create',
        'bookings',
        'invoices',
        'promotions',
        'payment-bills',
        'payment-receive',
        'payment-cashbank',
        'payment-reports',
        'payment-expenses',
        'approvals',
        'schedule',
        'packages',
        'package-categories',
        'package-event-types',
        'package-addons',
        'portfolio',
        'reviews',
        'settings-profile',
        'settings-homepage',
        'settings-templates',
        'settings-documents',
        'settings-users',
        'settings-subscription',
        'subscription-active',
        'subscription-packages',
        'subscription-bills',
        'subscription-history',
        'subscription-contract',
        ...(currentUser.role === 'Super Admin'
          ? ([
              'settings-tenants',
              'super-admin-services',
              'super-admin-invoices',
              'super-admin-contracts',
              'super-admin-customizer',
              'settings',
            ] as TabType[])
          : []),
        'settings-changelog',
        'account-security',
      ]
    : [
        'overview',
        'sales-new',
        'sales-create',
        'bookings',
        'invoices',
        'promotions',
        'payment-bills',
        'payment-receive',
        'payment-cashbank',
        'payment-reports',
        'payment-expenses',
        'approvals',
        'schedule',
        'packages',
        'package-categories',
        'package-event-types',
        'package-addons',
        'portfolio',
        'reviews',
        'settings-changelog',
        'account-security',
      ];

  const effectiveTab: TabType = allowedTabsForRole.includes(activeTab)
    ? activeTab
    : isClientRole
    ? 'client-services'
    : 'overview';

  const handleOpenOrderDetail = (b: Booking) => {
    if (b.blCode) {
      if (effectiveTab === 'bookings') {
        setSelectedBookingListDetail(b);
      } else {
        pendingBookingDetailRef.current = b;
        setActiveTab('bookings');
      }
      return;
    }
    if (effectiveTab === 'sales-new') {
      setSelectedSalesOrderDetail(b);
    } else {
      pendingSalesOrderDetailRef.current = b;
      setActiveTab('sales-new');
    }
  };

  const roleBadgeClass: Record<UserRole, string> = {
    'Super Admin': 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]',
    Owner: 'bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]',
    Admin: 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]',
    Client: 'bg-[#F5F5F5] text-[#595959] border border-[#E6EBF1]',
  };

  const clientPersonalBookings = bookings.filter((b) => {
    const bookingEmail = (b.clientEmail || '').trim().toLowerCase();
    const userEmail = (currentUser.email || '').trim().toLowerCase();
    return Boolean(bookingEmail && userEmail && bookingEmail === userEmail);
  });

  // Authenticated: Full Dashboard / Client Portal Page
  return (
    <div className="h-screen w-full bg-[#FAFAFB] flex flex-col md:flex-row font-sans text-slate-800 selection:bg-blue-100 selection:text-blue-900 overflow-hidden">
      {/* MOBILE SIDEBAR BACKDROP */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 md:hidden backdrop-blur-xs transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR NAVIGATION - Mantis Free React Admin System */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 md:w-64 h-full md:h-screen bg-white text-slate-800 flex flex-col shrink-0 transform transition-transform duration-200 ease-in-out md:translate-x-0 md:static border-r border-[#E6EBF1] overflow-hidden ${
          isMobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        {/* Studio branding header (shrink-0) */}
        <div className="p-4 sm:p-5 border-b border-[#E6EBF1] flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            {profile.brandLogo ? (
              <img
                src={profile.brandLogo}
                alt={`Logo ${profile.atelierName}`}
                className="h-8 w-auto max-w-14 object-contain shrink-0 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] p-0.5"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#E6F4FF] text-[#1677FF] flex items-center justify-center font-bold text-sm shrink-0">
                {profile.atelierName.charAt(0) || 'A'}
              </div>
            )}
            <div className="min-w-0">
              <h4 className="font-semibold text-sm text-slate-900 tracking-tight truncate leading-tight">
                {profile.atelierName}
              </h4>
            </div>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-base leading-none transition-colors"
            title="Tutup Menu"
          >
            <X className="w-4 h-4" />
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
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'overview'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <LayoutDashboard
                  className={`w-4 h-4 ${
                    effectiveTab === 'overview'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span>Overview</span>
              </button>

              <div>
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuGroup((prev) => (prev === 'sales' ? null : 'sales'))
                  }
                  className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors text-left ${
                    effectiveTab === 'sales-new' ||
                    effectiveTab === 'sales-create' ||
                    effectiveTab === 'bookings' ||
                    effectiveTab === 'invoices' ||
                    effectiveTab === 'promotions'
                      ? 'bg-slate-100/80 text-slate-900 font-semibold'
                      : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Receipt
                      className={`w-4 h-4 ${
                        effectiveTab === 'sales-new' ||
                        effectiveTab === 'sales-create' ||
                        effectiveTab === 'bookings' ||
                        effectiveTab === 'invoices' ||
                        effectiveTab === 'promotions'
                          ? 'text-[#1677FF]'
                          : 'text-slate-400 group-hover:text-[#1677FF]'
                      }`}
                    />
                    <span>Penjualan</span>
                  </div>
                  {salesDropdownOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                <div
                  className={`grid transition-all duration-200 ease-in-out ${
                    salesDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden ml-3.5 pl-2.5 border-l-2 border-[#E6EBF1] space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('sales-new');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'sales-new' || effectiveTab === 'sales-create'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <Plus
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'sales-new' || effectiveTab === 'sales-create'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Penjualan Baru (SO)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('bookings');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'bookings'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <CalendarCheck2
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'bookings'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Booking List (BL)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('invoices');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'invoices'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <FileText
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'invoices'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Invoice &amp; Print Faktur</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('promotions');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'promotions'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <Tag
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'promotions'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Promosi &amp; Diskon</span>
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuGroup((prev) => (prev === 'payment' ? null : 'payment'))
                  }
                  className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors text-left ${
                    effectiveTab === 'payment-bills' ||
                    effectiveTab === 'payment-receive' ||
                    effectiveTab === 'payment-cashbank' ||
                    effectiveTab === 'payment-reports' ||
                    effectiveTab === 'payment-expenses'
                      ? 'bg-slate-100/80 text-slate-900 font-semibold'
                      : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Wallet
                      className={`w-4 h-4 ${
                        effectiveTab === 'payment-bills' ||
                        effectiveTab === 'payment-receive' ||
                        effectiveTab === 'payment-cashbank' ||
                        effectiveTab === 'payment-reports' ||
                        effectiveTab === 'payment-expenses'
                          ? 'text-[#1677FF]'
                          : 'text-slate-400 group-hover:text-[#1677FF]'
                      }`}
                    />
                    <span>Pembayaran &amp; Kas</span>
                    {(() => {
                      const pendingPayCount = paymentTransactions.filter(
                        (t) => t.direction === 'in' && t.verificationStatus === 'pending'
                      ).length;
                      if (pendingPayCount === 0) return null;
                      return (
                        <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#FAAD14] text-white tabular-nums leading-none">
                          {pendingPayCount}
                        </span>
                      );
                    })()}
                  </div>
                  {paymentDropdownOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                <div
                  className={`grid transition-all duration-200 ease-in-out ${
                    paymentDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden ml-3.5 pl-2.5 border-l-2 border-[#E6EBF1] space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-bills');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'payment-bills'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <Receipt
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-bills'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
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
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'payment-receive'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <CreditCard
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-receive'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span className="flex-1">Terima Pembayaran</span>
                      {(() => {
                        const pendingPayCount = paymentTransactions.filter(
                          (t) => t.direction === 'in' && t.verificationStatus === 'pending'
                        ).length;
                        if (pendingPayCount === 0) return null;
                        return (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#FAAD14] text-white tabular-nums leading-none">
                            {pendingPayCount}
                          </span>
                        );
                      })()}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-cashbank');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'payment-cashbank'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <Landmark
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-cashbank'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Kas &amp; Rekening Bank</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-expenses');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'payment-expenses'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <Receipt
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-expenses'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Pengeluaran (Expense)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('payment-reports');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'payment-reports'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <BarChart3
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'payment-reports'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Laporan Keuangan</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('approvals');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'approvals'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <ShieldCheck
                  className={`w-4 h-4 ${
                    effectiveTab === 'approvals'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span className="flex-1">Approval</span>
                {(() => {
                  const pendingCancelCount = bookings.filter(
                    (b) => b.cancellationRequest?.status === 'pending' && b.status !== 'cancelled'
                  ).length;
                  if (pendingCancelCount === 0) return null;
                  return (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#CF1322] text-white tabular-nums leading-none">
                      {pendingCancelCount}
                    </span>
                  );
                })()}
              </button>

              <button
                onClick={() => {
                  setActiveTab('schedule');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'schedule'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <CalendarDays
                  className={`w-4 h-4 ${
                    effectiveTab === 'schedule'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span>Kalender &amp; Jadwal</span>
              </button>

              <div>
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuGroup((prev) => (prev === 'packages' ? null : 'packages'))
                  }
                  className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors text-left ${
                    effectiveTab === 'packages' ||
                    effectiveTab === 'package-categories' ||
                    effectiveTab === 'package-event-types' ||
                    effectiveTab === 'package-addons'
                      ? 'bg-slate-100/80 text-slate-900 font-semibold'
                      : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Tag
                      className={`w-4 h-4 ${
                        effectiveTab === 'packages' ||
                        effectiveTab === 'package-categories' ||
                        effectiveTab === 'package-event-types' ||
                        effectiveTab === 'package-addons'
                          ? 'text-[#1677FF]'
                          : 'text-slate-400 group-hover:text-[#1677FF]'
                      }`}
                    />
                    <span>Paket &amp; Harga</span>
                  </div>
                  {packagesDropdownOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                <div
                  className={`grid transition-all duration-200 ease-in-out ${
                    packagesDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden ml-3.5 pl-2.5 border-l-2 border-[#E6EBF1] space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('packages');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'packages'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <Tag
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'packages'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Daftar Harga Paket</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('package-categories');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'package-categories'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <FolderKanban
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'package-categories'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Kategori Paket</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('package-event-types');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'package-event-types'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <CalendarHeart
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'package-event-types'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Jenis Acara</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('package-addons');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                        effectiveTab === 'package-addons'
                          ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                          : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                      }`}
                    >
                      <Sparkles
                        className={`w-3.5 h-3.5 ${
                          effectiveTab === 'package-addons'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Add-On Layanan</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                onClick={() => {
                  setActiveTab('portfolio');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'portfolio'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <ImageIcon
                  className={`w-4 h-4 ${
                    effectiveTab === 'portfolio'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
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
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'reviews'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <MessageSquare
                  className={`w-4 h-4 ${
                    effectiveTab === 'reviews'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span>Ulasan Pelanggan</span>
              </button>

              {canManageSettings && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenuGroup((prev) => (prev === 'subscription' ? null : 'subscription'))
                    }
                    className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors text-left ${
                      effectiveTab === 'settings-subscription' ||
                      effectiveTab === 'subscription-active' ||
                      effectiveTab === 'subscription-packages' ||
                      effectiveTab === 'subscription-bills' ||
                      effectiveTab === 'subscription-history' ||
                      effectiveTab === 'subscription-contract'
                        ? 'bg-slate-100/80 text-slate-900 font-semibold'
                        : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <CreditCard
                        className={`w-4 h-4 ${
                          effectiveTab === 'settings-subscription' ||
                          effectiveTab === 'subscription-active' ||
                          effectiveTab === 'subscription-packages' ||
                          effectiveTab === 'subscription-bills' ||
                          effectiveTab === 'subscription-history' ||
                          effectiveTab === 'subscription-contract'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Langganan</span>
                    </div>
                    {subscriptionDropdownOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>

                  <div
                    className={`grid transition-all duration-200 ease-in-out ${
                      subscriptionDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden ml-3.5 pl-2.5 border-l-2 border-[#E6EBF1] space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('subscription-active');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'subscription-active' || effectiveTab === 'settings-subscription'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'subscription-active' || effectiveTab === 'settings-subscription'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Layanan Aktif</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('subscription-packages');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'subscription-packages'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Sparkles
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'subscription-packages'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Upgrade &amp; Paket</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('subscription-bills');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'subscription-bills'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Receipt
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'subscription-bills'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Tagihan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('subscription-history');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'subscription-history'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <History
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'subscription-history'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Riwayat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('subscription-contract');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'subscription-contract'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <FileText
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'subscription-contract'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Kontrak</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {canManageSettings && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenuGroup((prev) => (prev === 'setting' ? null : 'setting'))
                    }
                    className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors text-left ${
                      effectiveTab === 'settings-homepage' ||
                      effectiveTab === 'settings-templates' ||
                      effectiveTab === 'settings-documents' ||
                      effectiveTab === 'settings-profile' ||
                      effectiveTab === 'account-security' ||
                      (currentUser.role === 'Owner' && effectiveTab === 'settings-users')
                        ? 'bg-slate-100/80 text-slate-900 font-semibold'
                        : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Settings
                        className={`w-4 h-4 ${
                          effectiveTab === 'settings-homepage' ||
                          effectiveTab === 'settings-templates' ||
                          effectiveTab === 'settings-documents' ||
                          effectiveTab === 'settings-profile' ||
                          effectiveTab === 'account-security' ||
                          (currentUser.role === 'Owner' && effectiveTab === 'settings-users')
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Pengaturan Sistem</span>
                    </div>
                    {settingDropdownOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>

                  <div
                    className={`grid transition-all duration-200 ease-in-out ${
                      settingDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden ml-3.5 pl-2.5 border-l-2 border-[#E6EBF1] space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-profile');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'settings-profile'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Building2
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-profile'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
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
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'settings-homepage'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <LayoutTemplate
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-homepage'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Homepage Publik</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-templates');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'settings-templates'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <MessageCircle
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-templates'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>WhatsApp &amp; Template Pesan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-documents');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'settings-documents'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Palette
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'settings-documents'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Tampilan Dokumen</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('account-security');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'account-security'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <KeyRound
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'account-security'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Keamanan Akun</span>
                      </button>

                      {currentUser.role === 'Owner' && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('settings-users');
                            setIsMobileMenuOpen(false);
                          }}
                          className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                            effectiveTab === 'settings-users'
                              ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                              : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                          }`}
                        >
                          <Users
                            className={`w-3.5 h-3.5 ${
                              effectiveTab === 'settings-users'
                                ? 'text-[#1677FF]'
                                : 'text-slate-400 group-hover:text-[#1677FF]'
                            }`}
                          />
                          <span>Manajemen Akun Tim</span>
                        </button>
                      )}

                    </div>
                  </div>
                </div>
              )}

              {!canManageSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('account-security');
                    setOpenMenuGroup(null);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                    effectiveTab === 'account-security'
                      ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                      : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                  }`}
                >
                  <KeyRound
                    className={`w-4 h-4 ${
                      effectiveTab === 'account-security'
                        ? 'text-[#1677FF]'
                        : 'text-slate-400 group-hover:text-[#1677FF]'
                    }`}
                  />
                  <span>Keamanan Akun</span>
                </button>
              )}

              {/* Standalone Menu: Changelog Sistem */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('settings-changelog');
                  setOpenMenuGroup(null);
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'settings-changelog'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <History
                  className={`w-4 h-4 ${
                    effectiveTab === 'settings-changelog'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <div className="flex items-center justify-between flex-1">
                  <span>Changelog Sistem</span>
                  {currentUser.role !== 'Super Admin' && (
                    <span className="text-[10px] font-normal px-1.5 py-0.5 rounded bg-[#F5F5F5] text-[#8C8C8C] border border-[#E6EBF1]">
                      Read Only
                    </span>
                  )}
                </div>
              </button>

              {currentUser.role === 'Super Admin' && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenuGroup((prev) => (prev === 'superAdmin' ? null : 'superAdmin'))
                    }
                    className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors text-left ${
                      effectiveTab === 'settings-tenants' ||
                      effectiveTab === 'super-admin-services' ||
                      effectiveTab === 'super-admin-invoices' ||
                      effectiveTab === 'super-admin-contracts' ||
                      effectiveTab === 'super-admin-customizer' ||
                      effectiveTab === 'settings-users' ||
                      effectiveTab === 'settings'
                        ? 'bg-slate-100/80 text-slate-900 font-semibold'
                        : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Shield
                        className={`w-4 h-4 ${
                          effectiveTab === 'settings-tenants' ||
                          effectiveTab === 'super-admin-services' ||
                          effectiveTab === 'super-admin-invoices' ||
                          effectiveTab === 'super-admin-contracts' ||
                          effectiveTab === 'super-admin-customizer' ||
                          effectiveTab === 'settings-users' ||
                          effectiveTab === 'settings'
                            ? 'text-[#1677FF]'
                            : 'text-slate-400 group-hover:text-[#1677FF]'
                        }`}
                      />
                      <span>Super Admin</span>
                    </div>
                    {superAdminDropdownOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>

                  <div
                    className={`grid transition-all duration-200 ease-in-out ${
                      superAdminDropdownOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden ml-3.5 pl-2.5 border-l-2 border-[#E6EBF1] space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-tenants');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'settings-tenants'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1677FF]" />
                        <span>Dashboard</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('super-admin-services');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'super-admin-services'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1677FF]" />
                        <span>Layanan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('super-admin-invoices');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'super-admin-invoices'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Receipt className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1677FF]" />
                        <span>Invoice Langganan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('super-admin-contracts');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'super-admin-contracts'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1677FF]" />
                        <span>List Kontrak</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('super-admin-customizer');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'super-admin-customizer'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Palette
                          className={`w-3.5 h-3.5 ${
                            effectiveTab === 'super-admin-customizer'
                              ? 'text-[#1677FF]'
                              : 'text-slate-400 group-hover:text-[#1677FF]'
                          }`}
                        />
                        <span>Custom Tampilan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings-users');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'settings-users'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1677FF]" />
                        <span>Manajemen Akun &amp; Role</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('settings');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`group w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors text-left text-xs ${
                          effectiveTab === 'settings'
                            ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-2 border-[#1677FF]'
                            : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                        }`}
                      >
                        <Database className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1677FF]" />
                        <span>Integrasi Server</span>
                      </button>
                    </div>
                  </div>
                </div>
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
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'client-services'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <Layers
                  className={`w-4 h-4 ${
                    effectiveTab === 'client-services'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span>Pilih Layanan</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('client-bookings');
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'client-bookings'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <CalendarCheck2
                  className={`w-4 h-4 ${
                    effectiveTab === 'client-bookings'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span>Pesanan Saya</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('client-reviews');
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'client-reviews'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <Star
                  className={`w-4 h-4 ${
                    effectiveTab === 'client-reviews'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span>Ulasan Saya</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('account-security');
                  setIsMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left ${
                  effectiveTab === 'account-security'
                    ? 'bg-[#E6F4FF] text-[#1677FF] font-semibold border-r-3 border-[#1677FF]'
                    : 'text-slate-600 hover:bg-[#F5F5F5] hover:text-[#1677FF]'
                }`}
              >
                <KeyRound
                  className={`w-4 h-4 ${
                    effectiveTab === 'account-security'
                      ? 'text-[#1677FF]'
                      : 'text-slate-400 group-hover:text-[#1677FF]'
                  }`}
                />
                <span>Keamanan Akun</span>
              </button>
            </>
          )}
        </nav>
      </aside>

      {/* MAIN CONTENT AREA - Mantis Canvas */}
      <main className="flex-1 flex flex-col min-w-0 h-screen bg-[#FAFAFB] overflow-hidden">
        {/* Top Bar inside admin - Mantis Header */}
        <header className="sticky top-0 z-20 bg-white border-b border-[#E6EBF1] px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 shrink-0 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-[#E6EBF1] rounded-lg transition-colors shrink-0"
              aria-label="Buka Menu Navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Mantis Quick Global Search Bar (Studio Operational Staff Only) */}
            {canOperateStudio && (
              <div className="hidden sm:flex items-center gap-2 bg-[#FAFAFA] border border-[#E6EBF1] focus-within:border-[#1677FF] focus-within:ring-2 focus-within:ring-[#1677FF]/10 rounded-lg px-2.5 h-9 w-64 md:w-80 lg:w-96 text-xs transition-all">
                <Search className="w-3.5 h-3.5 text-[#8C8C8C] shrink-0" />
                <input
                  ref={globalSearchInputRef}
                  type="text"
                  placeholder="Cari SO, Klien, Invoice, Pasangan..."
                  value={globalSearchInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setGlobalSearchInput(val);
                    setSoSearch(val);
                    setBookingSearch(val);
                    setInvoiceSearch(val);
                  }}
                  className="flex-1 min-w-0 bg-transparent focus:outline-none text-slate-800 text-xs leading-none placeholder:text-[#BFBFBF]"
                />
                <kbd className="hidden lg:inline-flex items-center justify-center shrink-0 whitespace-nowrap h-5 px-1.5 text-[10px] font-sans font-medium leading-none tracking-tight text-[#8C8C8C] bg-white border border-[#D9D9D9] rounded shadow-2xs select-none">
                  Ctrl + K
                </kbd>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {currentUser && ['Super Admin', 'Owner', 'Admin'].includes(currentUser.role) && (
              <NotificationBell
                authToken={authToken}
                activeTenantId={activeTenantIdState}
                onSyncStore={() => {
                  if (authToken) {
                    void store.hydrateFromServer(authToken, true);
                  }
                }}
                onNavigateTab={(target) => {
                  if (target === 'approvals') {
                    setActiveTab('approvals');
                    setOpenMenuGroup(null);
                    return;
                  }
                  const dest: TabType = target === 'payment-receive' ? 'payment-receive' : 'sales-new';
                  setActiveTab(dest);
                  setOpenMenuGroup(dest === 'payment-receive' ? 'payment' : 'sales');
                }}
              />
            )}
            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="flex items-center gap-2 h-9 text-xs text-slate-800 hover:text-slate-950 px-2 rounded-lg hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-expanded={profileDropdownOpen}
                aria-label="Menu Profil Pengguna"
              >
                <div className="w-7 h-7 rounded-full bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] flex items-center justify-center overflow-hidden font-bold text-xs shrink-0">
                  {currentUser?.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    currentUser?.name?.charAt(0) || <UserCheck className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="leading-tight text-left hidden sm:block">
                  <span className="font-semibold text-slate-800 text-xs block leading-tight">{currentUser?.name}</span>
                  <span className="text-[10px] text-slate-500 font-medium block capitalize leading-tight">{currentUser?.role}</span>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${profileDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {profileDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileDropdownOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-lg border border-[#E6EBF1] py-1.5 z-40 text-xs">
                    <div className="px-3.5 py-2.5 border-b border-[#F0F0F0]">
                      <p className="font-semibold text-slate-900 truncate">{currentUser?.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{currentUser?.email}</p>
                      <span className="inline-block mt-1 text-[10px] font-semibold text-[#1677FF] bg-[#E6F4FF] px-1.5 py-0.5 rounded">
                        {currentUser?.role === 'Super Admin'
                          ? 'Super Administrator'
                          : currentUser?.role === 'Admin'
                          ? 'Administrator'
                          : currentUser?.role || 'Pengguna'}
                      </span>
                    </div>

                    {currentUser?.role === 'Super Admin' ? (
                      <div className="px-3.5 py-2.5 border-b border-[#F0F0F0] space-y-1.5">
                        <label
                          htmlFor="profile-tenant-switcher"
                          className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8C8C8C]"
                        >
                          <Globe className="w-3.5 h-3.5 text-[#1677FF] shrink-0" />
                          <span>Tenant Platform Aktif</span>
                        </label>
                        <select
                          id="profile-tenant-switcher"
                          value={activeTenantIdState}
                          disabled={isSwitchingTenant}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setProfileDropdownOpen(false);
                            void handleSwitchTenant(nextId);
                          }}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1] hover:border-[#91CAFF] focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15 focus:outline-none text-xs font-medium text-[#262626] cursor-pointer disabled:opacity-60 transition-colors"
                          aria-label="Pilih Tenant Platform Aktif"
                        >
                          {tenantsList.length > 0 ? (
                            tenantsList.map((t) => (
                              <option key={t.id} value={t.id}>
                                [{t.tenantCode || '01'}] {t.name} ({t.slug})
                              </option>
                            ))
                          ) : (
                            <option value={activeTenantIdState}>
                              [{store.getTenant()?.tenantCode || '01'}] {store.getTenant()?.name || 'Bisnis Utama'} ({store.getTenant()?.slug || 'default'})
                            </option>
                          )}
                        </select>
                        {isSwitchingTenant && (
                          <p className="text-[10.5px] text-[#1677FF]">Memuat data bisnis...</p>
                        )}
                      </div>
                    ) : (
                      <div className="px-3.5 py-2 border-b border-[#F0F0F0] flex items-center gap-2 text-[11px] text-[#595959]">
                        <Globe className="w-3.5 h-3.5 text-[#1677FF] shrink-0" />
                        <span className="truncate">
                          Bisnis: <strong className="text-[#262626] font-medium">{profile.atelierName || store.getTenant()?.name || 'Bisnis Utama'}</strong>
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        setActiveTab('account-security');
                        setOpenMenuGroup(canManageSettings ? 'setting' : null);
                      }}
                      className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-[#F5F5F5] hover:text-[#1677FF] flex items-center gap-2 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                      <span>Keamanan Akun</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        handleLogout();
                      }}
                      className="w-full text-left px-3.5 py-2 text-[#CF1322] hover:bg-[#FFF1F0] flex items-center gap-2 transition-colors font-medium border-t border-[#F0F0F0] mt-1 pt-2"
                    >
                      <LogOut className="w-3.5 h-3.5 text-[#FF4D4F]" />
                      <span>Keluar Akun</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* TAB CONTENT (flex-1 overflow-y-auto min-h-0) - Mantis Background */}
        <div className="p-4 sm:p-6 lg:p-8 flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#FAFAFB]">
          {(dbSyncStatus.databaseConnected === false || dbSyncStatus.dbSyncError) && (
            <div className="mb-5 p-3.5 rounded-xl border border-[#FFA39E] bg-[#FFF1F0] text-[#A8071A] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#CF1322] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {currentUser.role === 'Super Admin'
                      ? dbSyncStatus.databaseConnected === false
                        ? 'Database Supabase Belum Terhubung'
                        : 'Sinkronisasi Database Gagal'
                      : 'Koneksi Data Sedang Bermasalah'}
                  </p>
                  <p className="text-[#CF1322] mt-0.5 leading-relaxed">
                    {currentUser.role === 'Super Admin'
                      ? dbSyncStatus.dbSyncError ||
                        'Pastikan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY sudah dikonfigurasi di server. Aplikasi tidak menyimpan perubahan secara lokal atau browser.'
                      : 'Silakan muat ulang halaman atau hubungi pengelola platform jika kendala terus berlanjut.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => store.hydrateFromServer(authToken, true)}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-medium transition-colors"
                >
                  Coba Muat Ulang
                </button>
                {dbSyncStatus.dbSyncError && (
                  <button
                    type="button"
                    onClick={() => store.clearDbSyncError()}
                    className="px-2.5 py-1.5 rounded-lg border border-[#FFA39E] bg-white hover:bg-rose-100 text-[#CF1322] font-medium transition-colors"
                  >
                    Tutup
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mantis Breadcrumb Trail */}
          {(() => {
            type MenuGroupKey = 'sales' | 'payment' | 'packages' | 'subscription' | 'setting' | 'superAdmin';
            const breadcrumb: {
              group?: { label: string; menuGroup: MenuGroupKey; tab: typeof effectiveTab };
              current: string;
            } = (() => {
              switch (effectiveTab) {
                case 'overview':
                  return { current: 'Overview' };
                case 'sales-new':
                  return { group: { label: 'Penjualan', menuGroup: 'sales', tab: 'sales-new' }, current: 'Penjualan Baru (SO)' };
                case 'sales-create':
                  return { group: { label: 'Penjualan', menuGroup: 'sales', tab: 'sales-new' }, current: 'Buat SO Baru' };
                case 'bookings':
                  return { group: { label: 'Penjualan', menuGroup: 'sales', tab: 'sales-new' }, current: 'Booking List (BL)' };
                case 'invoices':
                  return { group: { label: 'Penjualan', menuGroup: 'sales', tab: 'sales-new' }, current: 'Invoice & Print Faktur' };
                case 'promotions':
                  return { group: { label: 'Penjualan', menuGroup: 'sales', tab: 'sales-new' }, current: 'Promosi & Diskon' };
                case 'payment-bills':
                  return { group: { label: 'Pembayaran & Kas', menuGroup: 'payment', tab: 'payment-bills' }, current: 'List Tagihan' };
                case 'payment-receive':
                  return { group: { label: 'Pembayaran & Kas', menuGroup: 'payment', tab: 'payment-bills' }, current: 'Terima Pembayaran' };
                case 'payment-cashbank':
                  return { group: { label: 'Pembayaran & Kas', menuGroup: 'payment', tab: 'payment-bills' }, current: 'Kas & Rekening Bank' };
                case 'payment-expenses':
                  return { group: { label: 'Pembayaran & Kas', menuGroup: 'payment', tab: 'payment-bills' }, current: 'Pengeluaran (Expense)' };
                case 'payment-reports':
                  return { group: { label: 'Pembayaran & Kas', menuGroup: 'payment', tab: 'payment-bills' }, current: 'Laporan Keuangan' };
                case 'approvals':
                  return { current: 'Approval' };
                case 'packages':
                  return { group: { label: 'Paket & Harga', menuGroup: 'packages', tab: 'packages' }, current: 'Daftar Harga Paket' };
                case 'package-categories':
                  return { group: { label: 'Paket & Harga', menuGroup: 'packages', tab: 'packages' }, current: 'Kategori Paket' };
                case 'package-event-types':
                  return { group: { label: 'Paket & Harga', menuGroup: 'packages', tab: 'packages' }, current: 'Jenis Acara' };
                case 'package-addons':
                  return { group: { label: 'Paket & Harga', menuGroup: 'packages', tab: 'packages' }, current: 'Add-On Layanan' };
                case 'settings-profile':
                  return { group: { label: 'Pengaturan Sistem', menuGroup: 'setting', tab: 'settings-profile' }, current: 'Profil & Alamat' };
                case 'settings-homepage':
                  return { group: { label: 'Pengaturan Sistem', menuGroup: 'setting', tab: 'settings-profile' }, current: 'Homepage Publik' };
                case 'settings-templates':
                  return { group: { label: 'Pengaturan Sistem', menuGroup: 'setting', tab: 'settings-profile' }, current: 'WhatsApp & Template Pesan' };
                case 'settings-documents':
                  return { group: { label: 'Pengaturan Sistem', menuGroup: 'setting', tab: 'settings-profile' }, current: 'Tampilan Dokumen' };
                case 'settings-subscription':
                case 'subscription-active':
                  return { group: { label: 'Langganan', menuGroup: 'subscription', tab: 'subscription-active' }, current: 'Layanan Aktif' };
                case 'subscription-packages':
                  return { group: { label: 'Langganan', menuGroup: 'subscription', tab: 'subscription-active' }, current: 'Upgrade & Paket' };
                case 'subscription-bills':
                  return { group: { label: 'Langganan', menuGroup: 'subscription', tab: 'subscription-active' }, current: 'Tagihan' };
                case 'subscription-history':
                  return { group: { label: 'Langganan', menuGroup: 'subscription', tab: 'subscription-active' }, current: 'Riwayat' };
                case 'subscription-contract':
                  return { group: { label: 'Langganan', menuGroup: 'subscription', tab: 'subscription-active' }, current: 'Kontrak' };
                case 'settings-users':
                  return currentUser.role === 'Owner'
                    ? { group: { label: 'Pengaturan Sistem', menuGroup: 'setting', tab: 'settings-profile' }, current: 'Manajemen Akun Tim' }
                    : { group: { label: 'Super Admin', menuGroup: 'superAdmin', tab: 'settings-tenants' }, current: 'Manajemen Akun & Role' };
                case 'settings-tenants':
                  return { group: { label: 'Super Admin', menuGroup: 'superAdmin', tab: 'settings-tenants' }, current: 'Dashboard' };
                case 'super-admin-services':
                  return { group: { label: 'Super Admin', menuGroup: 'superAdmin', tab: 'settings-tenants' }, current: 'Layanan' };
                case 'super-admin-invoices':
                  return { group: { label: 'Super Admin', menuGroup: 'superAdmin', tab: 'settings-tenants' }, current: 'Invoice Langganan' };
                case 'super-admin-contracts':
                  return { group: { label: 'Super Admin', menuGroup: 'superAdmin', tab: 'settings-tenants' }, current: 'List Kontrak' };
                case 'super-admin-customizer':
                  return { group: { label: 'Super Admin', menuGroup: 'superAdmin', tab: 'settings-tenants' }, current: 'Custom Tampilan' };
                case 'settings-changelog':
                  return { current: 'Changelog Sistem' };
                case 'settings':
                  return { group: { label: 'Super Admin', menuGroup: 'superAdmin', tab: 'settings-tenants' }, current: 'Integrasi Server' };
                case 'schedule':
                  return { current: 'Kalender & Jadwal' };
                case 'portfolio':
                  return { current: 'Gallery Portofolio' };
                case 'reviews':
                  return { current: 'Ulasan Pelanggan' };
                case 'account-security':
                  return canManageSettings
                    ? { group: { label: 'Pengaturan Sistem', menuGroup: 'setting', tab: 'settings-profile' }, current: 'Keamanan Akun' }
                    : { current: 'Keamanan Akun' };
                case 'client-services':
                  return { current: 'Pilih Layanan' };
                case 'client-bookings':
                  return { current: 'Pesanan Saya' };
                case 'client-reviews':
                  return { current: 'Ulasan Saya' };
                default:
                  return { current: effectiveTab };
              }
            })();

            return (
              <nav
                aria-label="Breadcrumb"
                className="mb-4 flex items-center gap-1.5 text-xs text-[#8C8C8C] overflow-x-auto whitespace-nowrap"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab(isClientRole ? 'client-services' : 'overview');
                    setOpenMenuGroup(null);
                  }}
                  className="inline-flex items-center gap-1 text-[#8C8C8C] hover:text-[#1677FF] transition-colors shrink-0"
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>Beranda</span>
                </button>
                {breadcrumb.group && (
                  <>
                    <ChevronRight className="w-3.5 h-3.5 text-[#BFBFBF] shrink-0" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuGroup(breadcrumb.group!.menuGroup);
                        setActiveTab(breadcrumb.group!.tab);
                      }}
                      className="text-[#8C8C8C] hover:text-[#1677FF] transition-colors shrink-0"
                    >
                      {breadcrumb.group.label}
                    </button>
                  </>
                )}
                <ChevronRight className="w-3.5 h-3.5 text-[#BFBFBF] shrink-0" aria-hidden="true" />
                <span aria-current="page" className="font-semibold text-[#262626] shrink-0">
                  {breadcrumb.current}
                </span>
              </nav>
            );
          })()}

              {isOwnerSignLink && !canManageSettings && !dismissOwnerLinkNotice && (
                <div className="mb-4 p-3.5 rounded-xl bg-[#FFFBE6] border border-[#FFE58F] text-xs text-[#AD6800] flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#D48806] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Akses Terbatas — Link Tanda Tangan Khusus Owner</p>
                      <p className="mt-0.5 text-[#874D00]">
                        Tautan tanda tangan kontrak kerja sama hanya dapat dibuka dan ditandatangani oleh akun dengan peran <strong>Owner</strong> bisnis (Anda masuk sebagai <strong>{currentUser.role}</strong>).
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissOwnerLinkNotice(true)}
                    className="p-1 rounded hover:bg-[#FFF1B8] text-[#AD6806] shrink-0"
                    aria-label="Tutup pemberitahuan"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* TAB: BUAT SALES ORDER (SO) BARU - FULL PAGE */}
              {effectiveTab === 'sales-create' && (
                <ReservationFlow
                  mode="page"
                  variant="admin"
                  isActive={true}
                  packages={packages}
                  profile={profile}
                  schedule={schedule}
                  settings={settings}
                  preSelectedPackage={selectedPkgForDashboardBooking}
                  existingBookings={bookings}
                  promotions={promotions}
                  serviceCategories={serviceCategories}
                  eventTypes={eventTypes}
                  onBackToList={() => {
                    setSelectedPkgForDashboardBooking(null);
                    setOpenMenuGroup('sales');
                    setActiveTab('sales-new');
                  }}
                  onBookingCreated={(newBooking) => {
                    if (onBookingCreated) {
                      return onBookingCreated(newBooking);
                    }
                    return true;
                  }}
                />
              )}

              {/* TAB: PENJUALAN BARU (SALES ORDER / SO) */}
              {effectiveTab === 'sales-new' && (() => {
                const activeSOCategories = serviceCategories.filter((c) => c.isActive);
                const hasActiveSOCategories = activeSOCategories.length > 0;
                const soCategoryOptions = getDynamicCategoryOptions(serviceCategories);
                const activeSOFilter =
                  hasActiveSOCategories && soCategoryOptions.some((o) => o.id === salesCategoryFilter)
                    ? salesCategoryFilter
                    : 'all';

                const soList = sortBookingsNewestFirst(
                  bookings.filter((b) => {
                    if (!matchesDynamicCategoryFilter(b, activeSOFilter, serviceCategories)) {
                      return false;
                    }
                    if (!matchesDateRange(b.createdAt, tableDateFrom, tableDateTo)) {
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
                  }),
                  'so'
                );
                const pagedSo = paginateList(soList, tablePageSize, tablePage);
                const hasSoFilters = Boolean(
                  tableDateFrom || tableDateTo || soSearch.trim() || activeSOFilter !== 'all'
                );

                if (selectedSalesOrderDetail) {
                  const so = selectedSalesOrderDetail;
                  const soCat = resolveBookingCategory(so);
                  const soCatLabel = resolveDynamicBookingCategoryLabel(so, serviceCategories);
                  const soBreak = getBookingCategoryBreakdown(so);
                  const canDeleteSo =
                    !so.blCode &&
                    (so.dpPaid || 0) <= 0 &&
                    !paymentTransactions.some((t) => t.bookingId === so.id);
                  return (
                    <div className="space-y-4 max-w-4xl">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedSalesOrderDetail(null)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-xs font-medium text-[#595959] hover:text-[#1677FF] transition-colors"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Kembali ke Daftar SO</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBookingData({ ...so })}
                            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>Edit Form</span>
                          </button>
                          {canDeleteSo && (
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: 'Hapus Sales Order?',
                                  description: `SO ${so.soCode || so.bookingCode} (${so.clientName}) belum memiliki BL maupun pembayaran. Yakin ingin menghapus?`,
                                  variant: 'danger',
                                  confirmLabel: 'Ya, Hapus',
                                  cancelLabel: 'Tidak',
                                });
                                if (!ok) return;
                                store.deleteBooking(so.id);
                                setSelectedSalesOrderDetail(null);
                              }}
                              className="px-3 py-1.5 text-xs font-medium bg-[#FFF1F0] border border-[#FFA39E] hover:bg-[#FFCCC7] text-[#CF1322] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_2px_8px_rgba(0,0,0,0.04)] overflow-hidden text-xs">
                        <div className="px-5 py-4 border-b border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-[#1677FF] block">
                              Detail Sales Order{soCatLabel ? ` · ${soCatLabel}` : ''}
                            </span>
                            <h3 className="text-base sm:text-lg font-bold text-[#262626] font-mono mt-0.5">
                              {so.soCode || so.bookingCode}
                            </h3>
                          </div>
                          <span className="text-[11px] text-[#8C8C8C]">
                            Dibuat: <strong className="text-[#262626]">{formatIndonesianDate(so.createdAt)}</strong>
                          </span>
                        </div>

                        <div className="p-4 sm:p-5 space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1]">
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Kode Client</span>
                              <span className="font-mono font-semibold text-[#262626]">{so.clientCode || '-'}</span>
                            </div>
                            {soCatLabel && (
                              <div>
                                <span className="text-[10px] text-[#8C8C8C] uppercase block">Kategori</span>
                                <span className="font-semibold text-[#262626]">{soCatLabel}</span>
                              </div>
                            )}
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Nama Client</span>
                              <span className="font-semibold text-[#262626]">{so.clientName}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Nama Pasangan</span>
                              <span className="text-slate-800">{so.partnerName || '-'}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Orang Tua / Wali</span>
                              <span className="text-slate-800">{so.parentsName || '-'}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">WhatsApp &amp; Sosmed</span>
                              <span className="text-slate-800 block">+{so.clientPhone}</span>
                              {so.socialMediaHandle && (
                                <span className="text-[11px] text-[#8C8C8C]">{so.socialMediaHandle}</span>
                              )}
                            </div>
                          </div>

                          <div className="p-4 bg-white rounded-xl border border-[#E6EBF1] space-y-2.5">
                            <div className="flex justify-between gap-2">
                              <span className="text-[#8C8C8C]">Paket Layanan</span>
                              <span className="font-semibold text-[#262626] text-right">{so.serviceName}</span>
                            </div>
                            {so.decorEventType && (
                              <div className="flex justify-between gap-2">
                                <span className="text-[#8C8C8C]">Jenis Acara Dekorasi</span>
                                <span className="font-medium text-[#262626]">{so.decorEventType}</span>
                              </div>
                            )}
                            {so.decorWidthMeters && (
                              <div className="flex justify-between gap-2">
                                <span className="text-[#8C8C8C]">Lebar Area Dekorasi</span>
                                <span className="font-medium text-[#262626]">{so.decorWidthMeters} meter</span>
                              </div>
                            )}
                            <div className="flex justify-between gap-2">
                              <span className="text-[#8C8C8C]">Tanggal Acara</span>
                              <span className="text-slate-800 font-medium">{formatIndonesianDate(so.eventDate)}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-[#8C8C8C]">Waktu Akad &amp; Kedatangan</span>
                              <span className="text-slate-800 text-right">
                                Akad {so.akadTime || '-'} {getTenantTimezoneAbbr(profile)} · Tim {so.eventTime} {getTenantTimezoneAbbr(profile)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-[#8C8C8C]">Layanan Tambahan</span>
                              <span className="text-slate-800">{soBreak.extraMakeupCount} orang</span>
                            </div>
                            {(so.estimatedGuests || 0) > 0 && (
                              <div className="flex justify-between gap-2">
                                <span className="text-[#8C8C8C]">Estimasi Tamu</span>
                                <span className="text-slate-800 tabular-nums">
                                  {(so.estimatedGuests || 0).toLocaleString('id-ID')} orang
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between gap-2">
                              <span className="text-[#8C8C8C]">Lokasi Acara</span>
                              <span className="text-slate-800 text-right max-w-sm">{so.eventLocation}</span>
                            </div>
                            {so.estimatedDistanceKm !== undefined && (
                              <div className="flex justify-between gap-2">
                                <span className="text-[#8C8C8C]">Estimasi Jarak</span>
                                <span className="text-[#0958D9] font-semibold tabular-nums">
                                  ± {formatDistanceKm(so.estimatedDistanceKm)}{profile.city ? ` (${profile.city})` : ''}
                                </span>
                              </div>
                            )}
                            {soCatLabel && soCat === 'both' && soBreak.decorAmount > 0 && soBreak.makeupAmount > 0 && (
                              <div className="flex justify-between gap-2 text-[11px] text-slate-600">
                                <span>Rincian Kategori</span>
                                <span className="tabular-nums">
                                  Decor {formatRupiah(soBreak.decorAmount)} · Makeup {formatRupiah(soBreak.makeupAmount)}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between pt-2 border-t border-[#F0F0F0] font-bold text-sm text-[#262626]">
                              <span>Total Nilai Penjualan</span>
                              <span className="tabular-nums">{formatRupiah(so.totalPrice)}</span>
                            </div>
                          </div>

                          {(() => {
                            if (so.blCode || (so.dpPaid || 0) > 0 || so.status === 'cancelled') return null;
                            const createdTs = new Date(so.createdAt).getTime();
                            const ageHours = Number.isFinite(createdTs)
                              ? (Date.now() - createdTs) / 3600000
                              : 0;
                            if (ageHours < 24) return null;
                            const isExpired72 = ageHours >= 72;
                            return (
                              <div
                                className={`p-3.5 rounded-xl border space-y-2.5 ${
                                  isExpired72
                                    ? 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
                                    : 'bg-[#FFFBE6] border-[#FFE58F] text-[#874D00]'
                                }`}
                              >
                                <div className="flex items-start gap-2">
                                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                  <div className="text-xs leading-relaxed">
                                    <p className="font-semibold">
                                      {isExpired72
                                        ? `Lewat Batas 3 Hari Belum Ada DP (${Math.floor(ageHours / 24)} hari)`
                                        : `Menunggu DP Lebih dari 24 Jam (${Math.floor(ageHours)} jam)`}
                                    </p>
                                    <p className="text-[11px] opacity-90 mt-0.5">
                                      {isExpired72
                                        ? 'Kirim pengingat terakhir atau batalkan Sales Order ini agar slot jadwal kembali terbuka.'
                                        : 'Lakukan follow up pembayaran DP agar jadwal acara segera terkunci ke Booking List.'}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReminderModalBooking(so);
                                      setSelectedReminderType('follow_up_dp');
                                      setReminderDispatchStatus('');
                                    }}
                                    className="px-3 py-1.5 bg-white border border-current/25 hover:bg-white/80 rounded-lg font-medium inline-flex items-center gap-1.5 text-[11px]"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>Follow Up DP via WA</span>
                                  </button>
                                  {isExpired72 && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const ok = await confirm({
                                          title: 'Batalkan Sales Order Melewati Batas DP?',
                                          description: `SO ${so.soCode || so.bookingCode} (${so.clientName}) belum menerima DP lebih dari 3 hari. Batalkan SO lalu buka template konfirmasi WA pembatalan?`,
                                          variant: 'danger',
                                          confirmLabel: 'Ya, Batalkan SO',
                                          cancelLabel: 'Batal',
                                        });
                                        if (!ok) return;
                                        const cancelledBooking: Booking = { ...so, status: 'cancelled' };
                                        if (onUpdateBooking) {
                                          onUpdateBooking(cancelledBooking);
                                        } else {
                                          onUpdateBookingStatus(so.id, 'cancelled');
                                        }
                                        setSelectedSalesOrderDetail(cancelledBooking);
                                        setReminderModalBooking(cancelledBooking);
                                        setSelectedReminderType('order_auto_cancelled');
                                        setReminderDispatchStatus('');
                                      }}
                                      className="px-3 py-1.5 bg-[#CF1322] hover:bg-[#A8071A] text-white rounded-lg font-medium inline-flex items-center gap-1.5 text-[11px]"
                                    >
                                      <Ban className="w-3 h-3" />
                                      <span>Batalkan SO &amp; Kabari WA</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()}

                          {so.blCode ? (
                            <div className="space-y-2">
                              <div className="p-3.5 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-[#389E0D]">
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                  <span>
                                    Sudah terkonfirmasi ke Booking List:{' '}
                                    <strong className="font-mono">{so.blCode}</strong>
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSalesOrderDetail(null);
                                    setOpenMenuGroup('sales');
                                    setActiveTab('bookings');
                                  }}
                                  className="text-[#237804] font-semibold hover:underline"
                                >
                                  Buka BL &rarr;
                                </button>
                              </div>
                              {!so.inCode && so.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmSOToInvoice(so)}
                                  className="w-full py-2 px-4 bg-white border border-[#91CAFF] hover:bg-[#E6F4FF] text-[#0958D9] rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                                >
                                  <FileText className="w-4 h-4" />
                                  <span>Terbitkan Invoice (Buat Kode IN)</span>
                                </button>
                              )}
                            </div>
                          ) : so.inCode && so.status !== 'cancelled' ? (
                            <div className="space-y-2">
                              <div className="p-3 bg-[#E6F4FF] border border-[#91CAFF] rounded-xl flex flex-wrap items-center justify-between gap-2 text-[#0958D9]">
                                <div className="flex items-center gap-2">
                                  <FileText className="w-4 h-4 shrink-0" />
                                  <span>
                                    Invoice sudah terbit:{' '}
                                    <strong className="font-mono">{so.inCode}</strong>
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSalesOrderDetail(null);
                                    setOpenMenuGroup('sales');
                                    setActiveTab('invoices');
                                    setSelectedInvoiceDetail(so);
                                  }}
                                  className="font-semibold hover:underline"
                                >
                                  Buka IN &rarr;
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleConfirmSOToBookingList(so)}
                                className="w-full py-2.5 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>Konfirmasi ke Booking List (Buat Kode BL)</span>
                              </button>
                            </div>
                          ) : so.status !== 'cancelled' ? (
                            <div className="space-y-2">
                              <button
                                type="button"
                                onClick={() => handleConfirmSOToInvoice(so)}
                                className="w-full py-2.5 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                              >
                                <FileText className="w-4 h-4" />
                                <span>Terbitkan Invoice (Buat Kode IN)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfirmSOToBookingList(so)}
                                className="w-full py-2 px-4 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>Langsung ke Booking List (Buat Kode BL)</span>
                              </button>
                            </div>
                          ) : null}
                        </div>

                        <div className="px-5 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setReminderModalBooking(so);
                              setSelectedReminderType(so.blCode ? 'order_confirmed' : 'order_created');
                              setReminderDispatchStatus('');
                            }}
                            className="px-3.5 py-2 bg-[#F6FFED] hover:bg-[#D9F7BE] text-[#389E0D] border border-[#B7EB8F] rounded-lg font-medium inline-flex items-center gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Kirim Pesan WA</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedSalesOrderDetail(null)}
                            className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium"
                          >
                            Kembali
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-4">
                    <AdminFilterToolbar
                      showDateRange
                      dateLabel="Rentang Tgl SO"
                      dateFrom={tableDateFrom}
                      dateTo={tableDateTo}
                      onDateFromChange={(v) => {
                        setTableDateFrom(v);
                        setTablePage(1);
                      }}
                      onDateToChange={(v) => {
                        setTableDateTo(v);
                        setTablePage(1);
                      }}
                      searchValue={soSearch}
                      onSearchChange={(v) => {
                        setSoSearch(v);
                        setTablePage(1);
                      }}
                      searchPlaceholder="Cari SO, Client, Pasangan, Layanan, atau Sosmed..."
                      filters={
                        hasActiveSOCategories ? (
                          <select
                            value={activeSOFilter}
                            onChange={(e) => {
                              setSalesCategoryFilter(e.target.value);
                              setTablePage(1);
                            }}
                            className={ADMIN_SELECT_CLS}
                            aria-label="Filter Kategori Sales Order"
                          >
                            {soCategoryOptions.map((catOpt) => (
                              <option key={catOpt.id} value={catOpt.id}>
                                {catOpt.label}
                              </option>
                            ))}
                          </select>
                        ) : undefined
                      }
                      pageSize={tablePageSize}
                      onPageSizeChange={(size) => {
                        setTablePageSize(size);
                        setTablePage(1);
                      }}
                      hasActiveFilters={hasSoFilters}
                      onReset={() => {
                        setTableDateFrom('');
                        setTableDateTo('');
                        setSoSearch('');
                        setSalesCategoryFilter('all');
                        setTablePage(1);
                      }}
                      actions={
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPkgForDashboardBooking(null);
                            setOpenMenuGroup('sales');
                            setActiveTab('sales-create');
                          }}
                          className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium shadow-xs transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Buat Penjualan Baru</span>
                        </button>
                      }
                    />

                    {currentUser.role === 'Super Admin' && authToken && selectedSoIds.length > 0 && (
                      <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-xs flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#CF1322] font-medium">
                          <strong>{selectedSoIds.length}</strong> pesanan (SO) dipilih. Pembayaran,
                          refund, dan mutasi kas yang terhubung akan ikut dibersihkan.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedSoIds([])}
                            className="h-8 px-3 rounded-lg border border-[#FFA39E] bg-white hover:bg-[#FFF1F0] text-[#CF1322] font-medium transition-colors"
                          >
                            Batal Pilih
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRowResetTarget({
                                bookingIds: selectedSoIds,
                                contextLabel: 'Penjualan / Sales Order (SO)',
                                previewCodes: bookings
                                  .filter((item) => selectedSoIds.includes(item.id))
                                  .map((item) => item.soCode || item.bookingCode),
                              })
                            }
                            className="h-8 px-3 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset Pilihan ({selectedSoIds.length}) · Super Admin</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] text-[#262626]">
                          <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                            <tr>
                              {currentUser.role === 'Super Admin' && authToken && (
                                <th className="p-3.5 w-10 text-center">
                                  <input
                                    type="checkbox"
                                    aria-label="Pilih semua SO di halaman ini"
                                    checked={
                                      pagedSo.pagedItems.length > 0 &&
                                      pagedSo.pagedItems.every((item) =>
                                        selectedSoIds.includes(item.id)
                                      )
                                    }
                                    onChange={(e) => {
                                      const pageIds = pagedSo.pagedItems.map((item) => item.id);
                                      if (e.target.checked) {
                                        setSelectedSoIds((prev) =>
                                          Array.from(new Set([...prev, ...pageIds]))
                                        );
                                      } else {
                                        setSelectedSoIds((prev) =>
                                          prev.filter((id) => !pageIds.includes(id))
                                        );
                                      }
                                    }}
                                    className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                                  />
                                </th>
                              )}
                              <th className="p-3.5 w-12">No</th>
                              <th className="p-3.5">Kode Client</th>
                              <th className="p-3.5">Kode SO</th>
                              <th className="p-3.5">Tanggal</th>
                              <th className="p-3.5">Nama Client</th>
                              <th className="p-3.5">Status</th>
                              <th className="p-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F0F0F0]">
                            {pagedSo.pagedItems.map((b, idx) => {
                              const canDeleteSo =
                                !b.blCode &&
                                (b.dpPaid || 0) <= 0 &&
                                !paymentTransactions.some((t) => t.bookingId === b.id);
                              const createdTs = new Date(b.createdAt).getTime();
                              const ageHours = Number.isFinite(createdTs)
                                ? (Date.now() - createdTs) / 3600000
                                : 0;
                              const isPendingDpFollowUp =
                                !b.blCode &&
                                (b.dpPaid || 0) <= 0 &&
                                b.status !== 'cancelled' &&
                                ageHours >= 24;
                              const isExpired72 = isPendingDpFollowUp && ageHours >= 72;
                              const isRowSelected = selectedSoIds.includes(b.id);
                              return (
                                <tr
                                  key={b.id}
                                  className={
                                    isRowSelected
                                      ? 'bg-[#FFF1F0]/45 hover:bg-[#FFF1F0]/70 transition-colors'
                                      : 'hover:bg-[#FAFAFA] transition-colors'
                                  }
                                >
                                  {currentUser.role === 'Super Admin' && authToken && (
                                    <td className="p-3.5 w-10 text-center">
                                      <input
                                        type="checkbox"
                                        aria-label={`Pilih ${b.soCode || b.bookingCode}`}
                                        checked={isRowSelected}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setSelectedSoIds((prev) =>
                                              prev.includes(b.id) ? prev : [...prev, b.id]
                                            );
                                          } else {
                                            setSelectedSoIds((prev) =>
                                              prev.filter((id) => id !== b.id)
                                            );
                                          }
                                        }}
                                        className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                                      />
                                    </td>
                                  )}
                                  <td className="p-3.5 tabular-nums text-[#8C8C8C]">{(pagedSo.startIdx || 1) + idx}</td>
                                  <td className="p-3.5 font-mono font-medium text-slate-800 tabular-nums whitespace-nowrap">
                                    {b.clientCode || '-'}
                                  </td>
                                  <td className="p-3.5 font-mono font-semibold text-[#262626] tabular-nums whitespace-nowrap">
                                    {b.soCode || b.bookingCode}
                                  </td>
                                  <td className="p-3.5 tabular-nums whitespace-nowrap">
                                    {formatIndonesianDate(b.createdAt)}
                                  </td>
                                  <td className="p-3.5 font-semibold text-[#262626]">
                                    {b.clientName}
                                  </td>
                                  <td className="p-3.5 whitespace-nowrap">
                                    {b.status === 'cancelled' ? (
                                      <span className="text-xs font-medium text-[#CF1322]">
                                        Dibatalkan
                                      </span>
                                    ) : b.blCode ? (
                                      <span className="text-xs font-medium text-[#389E0D]">
                                        Terkonfirmasi
                                      </span>
                                    ) : (
                                      <div className="space-y-0.5">
                                        <span className="text-xs font-medium text-[#D48806] block">
                                          Menunggu Konfirmasi
                                        </span>
                                        {isPendingDpFollowUp && (
                                          <span
                                            className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                              isExpired72
                                                ? 'bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]'
                                                : 'bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]'
                                            }`}
                                          >
                                            {isExpired72
                                              ? `> 3 Hari Tanpa DP`
                                              : `Perlu Follow Up DP`}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-3.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      {isPendingDpFollowUp && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReminderModalBooking(b);
                                            setSelectedReminderType(
                                              isExpired72 ? 'order_auto_cancelled' : 'follow_up_dp'
                                            );
                                            setReminderDispatchStatus('');
                                          }}
                                          className={`p-1.5 rounded-lg border transition-colors ${
                                            isExpired72
                                              ? 'text-[#CF1322] bg-[#FFF1F0] hover:bg-[#FFCCC7] border-[#FFA39E]'
                                              : 'text-[#AD6800] bg-[#FFFBE6] hover:bg-[#FFE58F] border-[#FFE58F]'
                                          }`}
                                          title={
                                            isExpired72
                                              ? 'SO > 3 Hari: Kirim WA Pengingat / Pembatalan'
                                              : 'Kirim WA Follow Up DP (>24 Jam)'
                                          }
                                          aria-label={`Follow Up DP ${b.soCode || b.bookingCode}`}
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setSelectedSalesOrderDetail(b)}
                                        className="p-1.5 text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] border border-[#E6EBF1] rounded-lg transition-colors"
                                        title="Detail Sales Order"
                                        aria-label={`Detail ${b.soCode || b.bookingCode}`}
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingBookingData({ ...b })}
                                        className="p-1.5 text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE0FF] border border-[#91CAFF] rounded-lg transition-colors"
                                        title="Edit Sales Order"
                                        aria-label={`Edit ${b.soCode || b.bookingCode}`}
                                      >
                                        <Edit className="w-3.5 h-3.5" />
                                      </button>
                                      {canDeleteSo && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            const ok = await confirm({
                                              title: 'Hapus Sales Order?',
                                              description: `SO ${b.soCode || b.bookingCode} (${b.clientName}) belum mempunyai Booking List (BL) dan pembayaran. Yakin ingin menghapus?`,
                                              variant: 'danger',
                                              confirmLabel: 'Ya, Hapus',
                                              cancelLabel: 'Tidak',
                                            });
                                            if (!ok) return;
                                            store.deleteBooking(b.id);
                                          }}
                                          className="p-1.5 text-[#CF1322] bg-[#FFF1F0] hover:bg-[#FFCCC7] border border-[#FFA39E] rounded-lg transition-colors"
                                          title="Hapus Sales Order"
                                          aria-label={`Hapus ${b.soCode || b.bookingCode}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                            {soList.length === 0 && (
                              <tr>
                                <td
                                  colSpan={currentUser.role === 'Super Admin' && authToken ? 8 : 7}
                                  className="p-8 text-center text-[#8C8C8C]"
                                >
                                  {hasActiveSOCategories
                                    ? 'Tidak ada data Sales Order untuk filter kategori/pencarian ini.'
                                    : soSearch.trim()
                                    ? 'Tidak ada data Sales Order yang cocok dengan pencarian ini.'
                                    : 'Belum ada data Sales Order tercatat.'}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      <AdminPaginationFooter
                        totalItems={soList.length}
                        startIdx={pagedSo.startIdx}
                        endIdx={pagedSo.endIdx}
                        currentPage={pagedSo.currentPage}
                        totalPages={pagedSo.totalPages}
                        onPageChange={setTablePage}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* TAB: INVOICES & PRINT FAKTUR PENJUALAN (IN) */}
              {effectiveTab === 'invoices' && (() => {
                const activeInvoiceCategories = serviceCategories.filter((c) => c.isActive);
                const hasActiveInvoiceCategories = activeInvoiceCategories.length > 0;
                const resolveInvoiceCategoryLabel = (b: Booking): string =>
                  resolveDynamicBookingCategoryLabel(b, serviceCategories);
                const invoiceCategoryOptions = getDynamicCategoryOptions(serviceCategories);

                const activeInvoiceFilter =
                  hasActiveInvoiceCategories &&
                  invoiceCategoryOptions.some((o) => o.id === invoiceCategoryFilter)
                    ? invoiceCategoryFilter
                    : 'all';

                const invoiceList = sortBookingsNewestFirst(
                  bookings.filter((b) => {
                    if (!b.inCode) return false;
                    if (!matchesDynamicCategoryFilter(b, activeInvoiceFilter, serviceCategories)) {
                      return false;
                    }
                    if (!matchesDateRange(b.inCreatedAt || b.createdAt, tableDateFrom, tableDateTo)) {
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
                  }),
                  'in'
                );
                const pagedInvoices = paginateList(invoiceList, tablePageSize, tablePage);
                const hasInvoiceFilters = Boolean(
                  tableDateFrom || tableDateTo || invoiceSearch.trim() || activeInvoiceFilter !== 'all'
                );
                const uninvoicedConfirmedBookings = bookings.filter(
                  (b) => !b.inCode && b.status !== 'cancelled'
                );

                if (selectedInvoiceDetail) {
                  const inv = selectedInvoiceDetail;
                  const invCatLabel = resolveInvoiceCategoryLabel(inv);
                  const invRemaining = Math.max(0, inv.totalPrice - (inv.dpPaid || 0));
                  const invTxs = paymentTransactions.filter((t) => t.bookingId === inv.id && t.direction === 'in');
                  return (
                    <div className="space-y-4 max-w-4xl">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoiceDetail(null)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-xs font-medium text-[#595959] hover:text-[#1677FF] transition-colors"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Kembali ke Daftar Invoice</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const overdue = computeBookingOverdueDays(inv);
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
                              setReminderModalBooking(inv);
                              setSelectedReminderType(defaultKey);
                              setReminderDispatchStatus('');
                            }}
                            className="px-3 py-1.5 bg-[#F6FFED] hover:bg-[#D9F7BE] text-[#389E0D] border border-[#B7EB8F] rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Kirim WA</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedInvoiceBooking(inv)}
                            className="px-3.5 py-1.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print Faktur PDF</span>
                          </button>
                        </div>
                      </div>

                      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_2px_8px_rgba(0,0,0,0.04)] overflow-hidden text-xs">
                        <div className="px-5 py-4 border-b border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-[#1677FF] block">
                              Detail Invoice{invCatLabel ? ` · ${invCatLabel}` : ''}
                            </span>
                            <h3 className="text-base sm:text-lg font-bold text-[#262626] font-mono mt-0.5">
                              {inv.inCode}
                            </h3>
                          </div>
                          <span className="text-[11px] text-[#8C8C8C]">
                            Tanggal Terbit:{' '}
                            <strong className="text-[#262626]">
                              {formatIndonesianDate(inv.inCreatedAt || inv.createdAt)}
                            </strong>
                          </span>
                        </div>

                        <div className="p-4 sm:p-5 space-y-4">
                          {inv.status === 'cancelled' && (
                            <div className="p-3.5 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] space-y-1">
                              <strong className="block">Acara / Invoice Dibatalkan</strong>
                              {inv.cancellationReason && <p>Alasan: {inv.cancellationReason}</p>}
                              <p className="text-[11px]">
                                Kebijakan: {getRefundPolicyLabel(inv.refundPolicy, inv.refundPercent)} · Refund:{' '}
                                <strong>{formatRupiah(inv.refundAmount || 0)}</strong>
                                {inv.refundReceiptCode ? ` (Ref: ${inv.refundReceiptCode})` : ''}
                              </p>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1]">
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Kode Client</span>
                              <span className="font-mono font-semibold text-[#262626]">{inv.clientCode || '-'}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Kode SO / BL</span>
                              <span className="font-mono text-[#262626]">{inv.soCode || '-'} · {inv.blCode || '-'}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Nama Client</span>
                              <span className="font-semibold text-[#262626]">{inv.clientName}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Paket Layanan</span>
                              <span className="font-medium text-[#262626]">{inv.serviceName}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Tanggal Acara</span>
                              <span className="text-[#262626]">{formatIndonesianDate(inv.eventDate)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Status</span>
                              <span className={`font-semibold ${inv.status === 'cancelled' ? 'text-[#CF1322]' : 'text-[#389E0D]'}`}>
                                {inv.status === 'cancelled' ? 'Dibatalkan' : invRemaining === 0 ? 'Lunas' : 'Invoice Terbit'}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                              <span className="text-[10px] text-[#8C8C8C] block">Total Tagihan</span>
                              <strong className="text-base text-[#262626] tabular-nums">{formatRupiah(inv.totalPrice)}</strong>
                            </div>
                            <div className="p-3.5 rounded-xl bg-[#F6FFED] border border-[#B7EB8F]">
                              <span className="text-[10px] text-[#389E0D] block">Sudah Dibayar</span>
                              <strong className="text-base text-[#237804] tabular-nums">{formatRupiah(inv.dpPaid || 0)}</strong>
                            </div>
                            <div className="p-3.5 rounded-xl bg-[#FFFBE6] border border-[#FFE58F]">
                              <span className="text-[10px] text-[#AD6800] block">Sisa Tagihan</span>
                              <strong className="text-base text-[#D48806] tabular-nums">{formatRupiah(invRemaining)}</strong>
                            </div>
                          </div>

                          {invTxs.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-[#F0F0F0]">
                              <h4 className="font-semibold text-[#262626]">Riwayat Pembayaran Masuk ({invTxs.length})</h4>
                              <div className="divide-y divide-[#F0F0F0] border border-[#E6EBF1] rounded-xl overflow-hidden">
                                {invTxs.map((tx) => (
                                  <div key={tx.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white">
                                    <div>
                                      <span className="font-mono font-semibold text-[#262626]">{tx.receiptCode}</span>
                                      <span className="text-[11px] text-[#8C8C8C] block">
                                        {formatIndonesianDate(tx.date)} · {tx.method} · {tx.verificationStatus || 'verified'}
                                      </span>
                                    </div>
                                    <strong className="tabular-nums text-[#262626]">{formatRupiah(tx.amount)}</strong>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {inv.blCode ? (
                            <div className="p-3.5 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-[#389E0D]">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>
                                  Booking List terbit:{' '}
                                  <strong className="font-mono">{inv.blCode}</strong>
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedInvoiceDetail(null);
                                  setOpenMenuGroup('sales');
                                  setActiveTab('bookings');
                                  setSelectedBookingListDetail(inv);
                                }}
                                className="text-[#237804] font-semibold hover:underline"
                              >
                                Buka BL &rarr;
                              </button>
                            </div>
                          ) : inv.status !== 'cancelled' ? (
                            <button
                              type="button"
                              onClick={() => {
                                const nowIso = new Date().toISOString();
                                const tCode = store.getTenant()?.tenantCode;
                                const blCode =
                                  inv.blCode ||
                                  generateNextDocumentCode('BL', bookings, nowIso, undefined, tCode);
                                const updated: Booking = {
                                  ...inv,
                                  blCode,
                                  soConfirmedAt: inv.soConfirmedAt || nowIso,
                                  blConfirmedAt: inv.blConfirmedAt || nowIso,
                                  status: inv.status === 'pending' ? 'confirmed' : inv.status,
                                };
                                if (onUpdateBooking) {
                                  onUpdateBooking(updated);
                                }
                                setSelectedInvoiceDetail(updated);
                              }}
                              className="w-full py-2.5 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Konfirmasi ke Booking List (Buat Kode BL)</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-4">
                    <AdminFilterToolbar
                      showDateRange
                      dateLabel="Rentang Tgl Invoice"
                      dateFrom={tableDateFrom}
                      dateTo={tableDateTo}
                      onDateFromChange={(v) => {
                        setTableDateFrom(v);
                        setTablePage(1);
                      }}
                      onDateToChange={(v) => {
                        setTableDateTo(v);
                        setTablePage(1);
                      }}
                      searchValue={invoiceSearch}
                      onSearchChange={(v) => {
                        setInvoiceSearch(v);
                        setTablePage(1);
                      }}
                      searchPlaceholder="Cari Kode Client, Kode IN, Kode BL, atau Nama Client..."
                      filters={
                        hasActiveInvoiceCategories ? (
                          <select
                            value={activeInvoiceFilter}
                            onChange={(e) => {
                              setInvoiceCategoryFilter(e.target.value);
                              setTablePage(1);
                            }}
                            className={ADMIN_SELECT_CLS}
                            aria-label="Filter Kategori Invoice"
                          >
                            {invoiceCategoryOptions.map((catOpt) => (
                              <option key={catOpt.id} value={catOpt.id}>
                                {catOpt.label}
                              </option>
                            ))}
                          </select>
                        ) : undefined
                      }
                      pageSize={tablePageSize}
                      onPageSizeChange={(size) => {
                        setTablePageSize(size);
                        setTablePage(1);
                      }}
                      hasActiveFilters={hasInvoiceFilters}
                      onReset={() => {
                        setTableDateFrom('');
                        setTableDateTo('');
                        setInvoiceSearch('');
                        setInvoiceCategoryFilter('all');
                        setTablePage(1);
                      }}
                      actions={
                        <button
                          type="button"
                          onClick={() => setCreateInvoiceModalOpen(true)}
                          className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            Buat Invoice Baru
                            {uninvoicedConfirmedBookings.length > 0 ? ` (${uninvoicedConfirmedBookings.length})` : ''}
                          </span>
                        </button>
                      }
                    />

                    <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] text-[#262626]">
                          <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                            <tr>
                              <th className="p-3.5 w-12">No</th>
                              <th className="p-3.5">Kode Client</th>
                              <th className="p-3.5">Kode IN</th>
                              <th className="p-3.5">Tanggal</th>
                              <th className="p-3.5">Nama Client</th>
                              <th className="p-3.5">Status</th>
                              <th className="p-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F0F0F0]">
                            {pagedInvoices.pagedItems.map((b, idx) => (
                                <tr key={b.id} className="hover:bg-[#FAFAFA] transition-colors">
                                  <td className="p-3.5 tabular-nums text-[#8C8C8C]">{(pagedInvoices.startIdx || 1) + idx}</td>
                                  <td className="p-3.5 font-mono font-medium text-slate-800 tabular-nums whitespace-nowrap">
                                    {b.clientCode || '-'}
                                  </td>
                                  <td className="p-3.5 font-mono font-semibold text-[#262626] tabular-nums whitespace-nowrap">
                                    {b.inCode}
                                  </td>
                                  <td className="p-3.5 tabular-nums whitespace-nowrap">
                                    {formatIndonesianDate(b.inCreatedAt || b.createdAt)}
                                  </td>
                                  <td className="p-3.5 font-semibold text-[#262626]">
                                    {b.clientName}
                                  </td>
                                  <td className="p-3.5 whitespace-nowrap">
                                    <span
                                      className={`text-xs font-medium ${
                                        b.status === 'cancelled'
                                          ? 'text-[#CF1322]'
                                          : 'text-[#389E0D]'
                                      }`}
                                    >
                                      {b.status === 'cancelled'
                                        ? 'Dibatalkan'
                                        : b.status === 'completed'
                                        ? 'Acara Selesai'
                                        : 'Invoice Terbit'}
                                    </span>
                                  </td>
                                  <td className="p-3.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedInvoiceDetail(b)}
                                        className="p-1.5 text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] border border-[#E6EBF1] rounded-lg transition-colors"
                                        title="Detail Invoice"
                                        aria-label={`Detail ${b.inCode}`}
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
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
                                        className="p-1.5 bg-[#F6FFED] hover:bg-[#D9F7BE] text-[#389E0D] border border-[#B7EB8F] rounded-lg transition-colors"
                                        title="Kirim Invoice via WhatsApp"
                                        aria-label={`Kirim WA ${b.inCode}`}
                                      >
                                        <Send className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedInvoiceBooking(b)}
                                        className="p-1.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg transition-colors"
                                        title="Print Faktur Invoice"
                                        aria-label={`Print ${b.inCode}`}
                                      >
                                        <Printer className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                            ))}
                            {invoiceList.length === 0 && (
                              <tr>
                                <td colSpan={7} className="p-8 text-center text-[#8C8C8C]">
                                  {hasActiveInvoiceCategories
                                    ? 'Belum ada Invoice yang diterbitkan untuk filter kategori/pencarian ini.'
                                    : invoiceSearch.trim()
                                    ? 'Belum ada Invoice yang cocok dengan pencarian ini.'
                                    : 'Belum ada Invoice yang diterbitkan.'}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      <AdminPaginationFooter
                        totalItems={invoiceList.length}
                        startIdx={pagedInvoices.startIdx}
                        endIdx={pagedInvoices.endIdx}
                        currentPage={pagedInvoices.currentPage}
                        totalPages={pagedInvoices.totalPages}
                        onPageChange={setTablePage}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* TAB: PROMOSI (PENJUALAN: KODE KUPON, DISKON KATEGORI, DISKON PRODUK) */}
              {effectiveTab === 'promotions' && (
                <PromotionsPanel
                  promotions={promotions}
                  packages={packages}
                  serviceCategories={serviceCategories}
                  onSavePromotions={onSavePromotions || ((next) => store.savePromotions(next))}
                />
              )}

              {/* TAB: PENGELUARAN (EXPENSE CLAIMS) */}
              {effectiveTab === 'payment-expenses' && (
                <ExpensesPanel
                  expenses={expenses || []}
                  cashAccounts={cashAccounts}
                  currentUser={currentUser}
                  onAddExpense={(exp) => onAddExpense ? onAddExpense(exp) : store.addExpense(exp)}
                  onUpdateExpense={(exp) => onUpdateExpense ? onUpdateExpense(exp) : store.updateExpense(exp)}
                  onDeleteExpense={(id) => onDeleteExpense ? onDeleteExpense(id) : store.deleteExpense(id)}
                  authToken={authToken}
                  r2PublicDomain={r2PublicDomain || settings.r2PublicDomain}
                  isSuperAdmin={currentUser.role === 'Super Admin'}
                  tenantId={activeTenantIdState}
                  tenantName={profile.atelierName || activeTenantIdState}
                  onAfterReset={async () => {
                    if (authToken) await store.hydrateFromServer(authToken, true);
                  }}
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
                  serviceCategories={serviceCategories}
                  authToken={authToken}
                  isSuperAdmin={currentUser.role === 'Super Admin'}
                  tenantId={activeTenantIdState}
                  tenantName={profile.atelierName || activeTenantIdState}
                  onAfterReset={async () => {
                    if (authToken) await store.hydrateFromServer(authToken, true);
                  }}
                  onSwitchToBills={() => setActiveTab('payment-bills')}
                  onSwitchToReceive={() => setActiveTab('payment-receive')}
                  onUpdateBooking={(updated) => {
                    if (onUpdateBooking) {
                      onUpdateBooking(updated);
                    } else {
                      onUpdateBookingStatus(updated.id, updated.status);
                    }
                  }}
                  onAddCashAccount={(acc) => onAddCashAccount && onAddCashAccount(acc)}
                  onUpdateCashAccount={(acc) => onUpdateCashAccount && onUpdateCashAccount(acc)}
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
                                  snippet: `Notifikasi pembayaran (${tx.receiptCode}) terkirim otomatis via WhatsApp`,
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

              {/* TAB 1: OVERVIEW - Mantis Analytics Dashboard */}
              {effectiveTab === 'overview' && (() => {
                const recentOrders = bookings.slice(0, 7);
                const nowDate = new Date();
                const todayIso = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
                const currMonthPrefix = todayIso.slice(0, 7);
                const prevDate = new Date(nowDate.getFullYear(), nowDate.getMonth() - 1, 1);
                const prevMonthPrefix = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
                const currMonthRev = bookings
                  .filter((b) => b.status !== 'cancelled' && (b.createdAt || '').startsWith(currMonthPrefix))
                  .reduce((s, b) => s + b.totalPrice, 0);
                const prevMonthRev = bookings
                  .filter((b) => b.status !== 'cancelled' && (b.createdAt || '').startsWith(prevMonthPrefix))
                  .reduce((s, b) => s + b.totalPrice, 0);
                const hasPrevMonthData = prevMonthRev > 0;
                const momDeltaPct = hasPrevMonthData
                  ? Math.round(((currMonthRev - prevMonthRev) / prevMonthRev) * 1000) / 10
                  : null;
                const upcomingAgenda = [...bookings]
                  .filter((b) => b.status !== 'cancelled' && b.eventDate >= todayIso)
                  .sort((a, b) =>
                    a.eventDate !== b.eventDate
                      ? a.eventDate.localeCompare(b.eventDate)
                      : (a.eventTime || '').localeCompare(b.eventTime || '')
                  )
                  .slice(0, 4);

                const computeAccountBalance = (acc: CashBankAccount) => {
                  const txs = paymentTransactions.filter((t) => t.accountId === acc.id && isTxVerified(t));
                  const totalIn = txs.filter((t) => t.direction === 'in').reduce((s, t) => s + t.amount, 0);
                  const totalOut = txs.filter((t) => t.direction === 'out').reduce((s, t) => s + t.amount, 0);
                  return acc.openingBalance + totalIn - totalOut;
                };
                const totalCashBankBalance = cashAccounts && cashAccounts.length > 0
                  ? cashAccounts.reduce((sum, a) => sum + computeAccountBalance(a), 0)
                  : totalDpCollected;

                return (
                  <div className="space-y-4">
                    {/* Mantis Analytics 4-Card KPI Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {/* KPI 1: Total Omset Penjualan */}
                      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-[#91CAFF] transition-all">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">
                            Total Penjualan (SO)
                          </span>
                          <div className="w-7 h-7 rounded-lg bg-[#E6F4FF] text-[#1677FF] flex items-center justify-center shrink-0">
                            <ShoppingBag className="w-3.5 h-3.5" />
                          </div>
                        </div>
                        <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tracking-tight tabular-nums">
                          {formatRupiah(totalRevenue)}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1.5 pt-1.5 border-t border-[#F0F0F0]">
                          {momDeltaPct !== null ? (
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.2 rounded border ${
                                momDeltaPct >= 0
                                  ? 'text-[#52C41A] bg-[#F6FFED] border-[#B7EB8F]'
                                  : 'text-[#CF1322] bg-[#FFF1F0] border-[#FFA39E]'
                              }`}
                            >
                              <ArrowUpRight className={`w-2.5 h-2.5 ${momDeltaPct < 0 ? 'rotate-90' : ''}`} />
                              {momDeltaPct >= 0 ? `+${momDeltaPct}%` : `${momDeltaPct}%`}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1677FF] bg-[#E6F4FF] border border-[#91CAFF] px-1.5 py-0.2 rounded tabular-nums">
                              {bookings.filter((b) => b.status !== 'cancelled').length} aktif
                            </span>
                          )}
                          <span className="text-[11px] text-[#8C8C8C] truncate">
                            {bookings.length} transaksi tercatat
                          </span>
                        </div>
                      </div>

                      {/* KPI 2: Uang Muka DP Terkumpul */}
                      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-[#91CAFF] transition-all">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">
                            DP Masuk Terverifikasi
                          </span>
                          <div className="w-7 h-7 rounded-lg bg-[#F6FFED] text-[#52C41A] flex items-center justify-center shrink-0">
                            <Wallet className="w-3.5 h-3.5" />
                          </div>
                        </div>
                        <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tracking-tight tabular-nums">
                          {formatRupiah(totalDpCollected)}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1.5 pt-1.5 border-t border-[#F0F0F0]">
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#52C41A] bg-[#F6FFED] border border-[#B7EB8F] px-1.5 py-0.2 rounded">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Kas/Bank
                          </span>
                          <span className="text-[11px] text-[#8C8C8C] truncate">
                            Saldo cair di rekening
                          </span>
                        </div>
                      </div>

                      {/* KPI 3: Booking Terkonfirmasi */}
                      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-[#91CAFF] transition-all">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">
                            Booking Terkonfirmasi (BL)
                          </span>
                          <div className="w-7 h-7 rounded-lg bg-[#E6F4FF] text-[#1677FF] flex items-center justify-center shrink-0">
                            <CalendarCheck2 className="w-3.5 h-3.5" />
                          </div>
                        </div>
                        <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tracking-tight tabular-nums">
                          {confirmedBookings.length}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1.5 pt-1.5 border-t border-[#F0F0F0]">
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1677FF] bg-[#E6F4FF] border border-[#91CAFF] px-1.5 py-0.2 rounded">
                            <Activity className="w-2.5 h-2.5" /> Siap Acara
                          </span>
                          <span className="text-[11px] text-[#8C8C8C] truncate">
                            Siap dikirim reminder
                          </span>
                        </div>
                      </div>

                      {/* KPI 4: Menunggu Verifikasi DP */}
                      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-[#91CAFF] transition-all">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">
                            Menunggu Konfirmasi
                          </span>
                          <div className="w-7 h-7 rounded-lg bg-[#FFFBE6] text-[#FAAD14] flex items-center justify-center shrink-0">
                            <Clock className="w-3.5 h-3.5" />
                          </div>
                        </div>
                        <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tracking-tight tabular-nums">
                          {pendingBookings.length}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1.5 pt-1.5 border-t border-[#F0F0F0]">
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#FAAD14] bg-[#FFFBE6] border border-[#FFE58F] px-1.5 py-0.2 rounded">
                            Follow-up
                          </span>
                          <span className="text-[11px] text-[#8C8C8C] truncate">
                            Perlu verifikasi DP
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Mantis 2-Column Split Layout */}
                    <div className="grid grid-cols-12 gap-4">
                      {/* Left Column (8 of 12): Recent Orders Table & Integration Banner */}
                      <div className="col-span-12 lg:col-span-8 space-y-4">
                        {/* Recent Orders Table (Ant Design / Mantis styled) */}
                        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
                          <div className="p-4 border-b border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white">
                            <h4 className="text-sm font-semibold text-[#262626]">
                              Pesanan Penjualan Terbaru
                            </h4>
                            <button
                              type="button"
                              onClick={() => setActiveTab('sales-new')}
                              className="text-xs text-[#1677FF] hover:text-[#0958D9] font-semibold inline-flex items-center gap-1 transition-colors self-start sm:self-auto"
                            >
                              <span>Lihat Semua SO</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {(() => {
                            const hasOverviewCategories = serviceCategories.some((c) => c.isActive);
                            return (
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-[13px] text-[#262626]">
                                  <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] text-[11px] font-semibold uppercase tracking-wider">
                                    <tr>
                                      <th className="py-3 px-3.5 w-10">No</th>
                                      <th className="py-3 px-3.5">Kode Transaksi</th>
                                      <th className="py-3 px-3.5">Klien &amp; Pasangan</th>
                                      {hasOverviewCategories && <th className="py-3 px-3.5">Kategori</th>}
                                      <th className="py-3 px-3.5">Tanggal Acara</th>
                                      <th className="py-3 px-3.5 text-right">Nilai Total</th>
                                      <th className="py-3 px-3.5">Status</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#F0F0F0]">
                                    {recentOrders.length === 0 ? (
                                      <tr>
                                        <td colSpan={hasOverviewCategories ? 7 : 6} className="py-8 text-center text-xs text-[#8C8C8C]">
                                          Belum ada pesanan penjualan yang tercatat. Klik &quot;Buat Penjualan Baru&quot; di menu Penjualan untuk membuat SO.
                                        </td>
                                      </tr>
                                    ) : (
                                      recentOrders.map((b, idx) => (
                                        <tr key={b.id} className="hover:bg-[#FAFAFA] transition-colors">
                                          <td className="py-3 px-3.5 text-[#8C8C8C] tabular-nums text-xs">
                                            {idx + 1}
                                          </td>
                                          <td className="py-3 px-3.5">
                                            <span className="font-mono font-semibold text-[#1677FF] block text-xs">
                                              {b.blCode || b.soCode || b.bookingCode}
                                            </span>
                                            {b.clientCode && (
                                              <span className="font-mono text-[10px] text-[#8C8C8C]">
                                                {b.clientCode}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-3 px-3.5">
                                            <span className="font-semibold text-[#262626] block text-xs">
                                              {b.clientName}
                                              {b.partnerName ? ` & ${b.partnerName}` : ''}
                                            </span>
                                            <span className="text-[11px] text-[#8C8C8C] block truncate max-w-44">
                                              {b.serviceName}
                                            </span>
                                          </td>
                                          {hasOverviewCategories && (
                                            <td className="py-3 px-3.5 whitespace-nowrap">
                                              <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                                {resolveDynamicBookingCategoryLabel(b, serviceCategories)}
                                              </span>
                                            </td>
                                          )}
                                        <td className="py-3 px-3.5 tabular-nums whitespace-nowrap">
                                          <span className="font-medium text-[#262626] block text-xs">
                                            {formatIndonesianDate(b.eventDate)}
                                          </span>
                                          <span className="text-[11px] text-[#8C8C8C]">
                                            {b.akadTime ? `Akad ${b.akadTime} ${getTenantTimezoneAbbr(profile)}` : `${b.eventTime} ${getTenantTimezoneAbbr(profile)}`}
                                          </span>
                                        </td>
                                        <td className="py-3 px-3.5 text-right font-semibold text-[#262626] tabular-nums text-xs whitespace-nowrap">
                                          {formatRupiah(b.totalPrice)}
                                        </td>
                                        <td className="py-3 px-3.5 whitespace-nowrap">
                                          <span
                                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium capitalize ${
                                              b.status === 'confirmed'
                                                ? 'bg-[#F6FFED] text-[#52C41A] border border-[#B7EB8F]'
                                                : b.status === 'pending'
                                                ? 'bg-[#FFFBE6] text-[#FAAD14] border border-[#FFE58F]'
                                                : b.status === 'completed'
                                                ? 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                                                : 'bg-[#FFF1F0] text-[#FF4D4F] border border-[#FFA39E]'
                                            }`}
                                          >
                                            {b.status === 'confirmed'
                                              ? 'Terkonfirmasi'
                                              : b.status === 'pending'
                                              ? 'Menunggu DP'
                                              : b.status === 'completed'
                                              ? 'Selesai'
                                              : 'Dibatalkan'}
                                          </span>
                                        </td>
                                      </tr>
                                      ))
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Fonnte WhatsApp Gateway Integration Banner */}
                        <div className="bg-white p-4 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="p-2 bg-[#F6FFED] text-[#52C41A] border border-[#B7EB8F] rounded-lg shrink-0">
                              <MessageCircle className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-xs font-bold text-[#262626] uppercase tracking-wider">
                                  {currentUser.role === 'Super Admin'
                                    ? 'Gateway WhatsApp Fonnte ERP'
                                    : 'Otomasi Pesan WhatsApp'}
                                </h4>
                                <span className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-semibold ${
                                  envDiagnostics?.hasFonnteToken
                                    ? 'bg-[#F6FFED] text-[#52C41A] border border-[#B7EB8F]'
                                    : 'bg-[#FFFBE6] text-[#FAAD14] border border-[#FFE58F]'
                                }`}>
                                  {envDiagnostics?.hasFonnteToken ? 'Aktif' : 'Perlu Setup'}
                                </span>
                              </div>
                              <p className="text-xs text-[#8C8C8C] mt-1 leading-relaxed">
                                {currentUser.role === 'Super Admin'
                                  ? envDiagnostics?.hasFonnteToken
                                    ? 'Fonnte Server Gateway beroperasi langsung dari backend. Notifikasi konfirmasi, pengingat H-3, H-1, dan rundown terkirim otomatis ke klien.'
                                    : 'Gunakan tombol WhatsApp Langsung di tiap transaksi, atau atur FONNTE_API_TOKEN di Secrets server agar pengiriman berjalan otomatis.'
                                  : envDiagnostics?.hasFonnteToken
                                  ? 'Notifikasi konfirmasi, pengingat jadwal (H-3, H-1), dan pembaruan pesanan dikirim otomatis ke WhatsApp klien.'
                                  : 'Gunakan tombol WhatsApp Langsung di tiap transaksi, atau hubungi pengelola platform untuk mengaktifkan pengiriman otomatis.'}
                              </p>
                            </div>
                          </div>
                          {canManageSettings && (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveTab(
                                  currentUser.role === 'Super Admin' ? 'settings' : 'settings-templates'
                                )
                              }
                              className="px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-[#1677FF] bg-[#FAFAFA] hover:bg-[#F5F5F5] border border-[#D9D9D9] hover:border-[#1677FF] rounded-lg transition-colors whitespace-nowrap self-start md:self-auto shrink-0"
                            >
                              Konfigurasi Gateway &rarr;
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Right Column (4 of 12): Cash Bank Summary & Upcoming Events */}
                      <div className="col-span-12 lg:col-span-4 space-y-4">
                        {/* Widget 1: Saldo Kas & Bank */}
                        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-4">
                          <div className="flex items-center justify-between pb-3 border-b border-[#F0F0F0]">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded bg-[#E6F4FF] text-[#1677FF] flex items-center justify-center">
                                <Landmark className="w-3.5 h-3.5" />
                              </div>
                              <h4 className="text-xs font-bold text-[#262626] uppercase tracking-wider">
                                Saldo Kas &amp; Bank
                              </h4>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('payment-cashbank')}
                              className="text-xs text-[#1677FF] hover:text-[#0958D9] font-medium"
                            >
                              Kelola &rarr;
                            </button>
                          </div>

                          <div className="mt-3.5 space-y-2.5">
                            {cashAccounts && cashAccounts.length > 0 ? (
                              cashAccounts.map((acc) => (
                                <div
                                  key={acc.id}
                                  className="p-3 rounded-lg bg-[#FAFAFA] border border-[#F0F0F0] flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <span className="font-semibold text-xs text-[#262626] block truncate">
                                      {acc.name}
                                    </span>
                                    <span className="font-mono text-[10px] text-[#8C8C8C] block truncate">
                                      {acc.accountNumber || acc.type}
                                    </span>
                                  </div>
                                  <span className="font-semibold text-xs text-[#262626] tabular-nums shrink-0">
                                    {formatRupiah(computeAccountBalance(acc))}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#F0F0F0] flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-semibold text-xs text-[#262626] block">
                                    Kas Tunai &amp; Rekening Utama
                                  </span>
                                  <span className="text-[10px] text-[#8C8C8C] block">
                                    Total akumulasi DP masuk
                                  </span>
                                </div>
                                <span className="font-semibold text-xs text-[#262626] tabular-nums shrink-0">
                                  {formatRupiah(totalDpCollected)}
                                </span>
                              </div>
                            )}

                            <div className="pt-2 flex items-center justify-between text-xs">
                              <span className="text-[#8C8C8C] font-medium">Total Likuiditas:</span>
                              <span className="font-bold text-[#1677FF] text-sm tabular-nums">
                                {formatRupiah(totalCashBankBalance)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Widget 2: Agenda Acara Terdekat */}
                        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] p-4">
                          <div className="flex items-center justify-between pb-3 border-b border-[#F0F0F0]">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded bg-[#FFFBE6] text-[#FAAD14] flex items-center justify-center">
                                <CalendarDays className="w-3.5 h-3.5" />
                              </div>
                              <h4 className="text-xs font-bold text-[#262626] uppercase tracking-wider">
                                Agenda Terdekat
                              </h4>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('schedule')}
                              className="text-xs text-[#1677FF] hover:text-[#0958D9] font-medium"
                            >
                              Kalender &rarr;
                            </button>
                          </div>

                          <div className="mt-3.5 space-y-3">
                            {upcomingAgenda.length === 0 ? (
                              <p className="text-xs text-[#8C8C8C] text-center py-4">
                                Belum ada agenda acara mendatang.
                              </p>
                            ) : (
                              upcomingAgenda.map((b) => (
                                <div
                                  key={b.id}
                                  className="p-3 rounded-lg bg-[#FAFAFA] border border-[#F0F0F0] space-y-2 hover:border-[#1677FF]/40 transition-colors"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-xs text-[#262626] truncate">
                                      {b.clientName}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.2 rounded text-[10px] font-medium capitalize shrink-0 ${
                                        b.status === 'confirmed'
                                          ? 'bg-[#F6FFED] text-[#52C41A] border border-[#B7EB8F]'
                                          : b.status === 'pending'
                                          ? 'bg-[#FFFBE6] text-[#FAAD14] border border-[#FFE58F]'
                                          : 'bg-slate-100 text-slate-700'
                                      }`}
                                    >
                                      {b.status === 'confirmed' ? 'BL' : 'SO'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[#8C8C8C] truncate">
                                    {b.serviceName}
                                  </p>
                                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F0F0F0]">
                                    <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                                      {formatIndonesianDate(b.eventDate)} ({b.eventTime} {getTenantTimezoneAbbr(profile)})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReminderModalBooking(b);
                                        setSelectedReminderType('reminder_h3');
                                        setReminderDispatchStatus('');
                                      }}
                                      className="px-2 py-0.8 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded text-[10px] font-semibold transition-colors flex items-center gap-1 shrink-0"
                                      title="Kirim pengingat WhatsApp"
                                    >
                                      <Send className="w-2.5 h-2.5" />
                                      <span>WA</span>
                                    </button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB 2: BOOKING LIST (BL) */}
              {effectiveTab === 'bookings' && (() => {
                const activeBLCategories = serviceCategories.filter((c) => c.isActive);
                const hasActiveBLCategories = activeBLCategories.length > 0;
                const blCategoryOptions = getDynamicCategoryOptions(serviceCategories);
                const activeBLFilter =
                  hasActiveBLCategories && blCategoryOptions.some((o) => o.id === salesCategoryFilter)
                    ? salesCategoryFilter
                    : 'all';
                const bookingListRows = sortBookingsNewestFirst(
                  filteredBookings.filter(
                    (b) => Boolean(b.blCode) && matchesDateRange(b.soConfirmedAt || b.createdAt, tableDateFrom, tableDateTo)
                  ),
                  'bl'
                );
                const pagedBl = paginateList(bookingListRows, tablePageSize, tablePage);
                const hasBlFilters = Boolean(
                  tableDateFrom ||
                    tableDateTo ||
                    bookingSearch.trim() ||
                    activeBLFilter !== 'all' ||
                    bookingFilterStatus !== 'all'
                );

                if (cancellingBooking && currentUser) {
                  return (
                    <BookingCancelPage
                      booking={cancellingBooking}
                      paymentTransactions={paymentTransactions}
                      cashAccounts={cashAccounts}
                      currentUser={currentUser}
                      authToken={authToken}
                      onBack={() => setCancellingBooking(null)}
                      onGoToApprovals={() => {
                        setCancellingBooking(null);
                        setActiveTab('approvals');
                      }}
                      onDone={(updated, pendingApproval) => {
                        onUpdateBooking?.(updated);
                        if (selectedBookingListDetail?.id === updated.id) {
                          setSelectedBookingListDetail(updated);
                        }
                        setCancellingBooking(null);
                        if (pendingApproval) {
                          setActiveTab('approvals');
                        }
                      }}
                    />
                  );
                }

                if (selectedBookingListDetail) {
                  const bl = selectedBookingListDetail;
                  const blCat = resolveBookingCategory(bl);
                  const blCatLabel = resolveDynamicBookingCategoryLabel(bl, serviceCategories);
                  const blBreak = getBookingCategoryBreakdown(bl);
                  const isPendingCancel = bl.cancellationRequest?.status === 'pending' && bl.status !== 'cancelled';
                  return (
                    <div className="space-y-4 max-w-4xl">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedBookingListDetail(null)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-xs font-medium text-[#595959] hover:text-[#1677FF] transition-colors"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Kembali ke Booking List</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingBookingData({ ...bl })}
                            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg inline-flex items-center gap-1.5"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>Edit Form</span>
                          </button>
                          {bl.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => setCancellingBooking(bl)}
                              className="px-3 py-1.5 text-xs font-semibold bg-[#FFF1F0] border border-[#FFA39E] hover:bg-[#FFCCC7] text-[#CF1322] rounded-lg inline-flex items-center gap-1.5"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{isPendingCancel ? 'Lihat Status Batal' : 'Batalkan Acara'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_2px_8px_rgba(0,0,0,0.04)] overflow-hidden text-xs">
                        <div className="px-5 py-4 border-b border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-[#1677FF] block">
                              Detail Booking List{blCatLabel ? ` · ${blCatLabel}` : ''}
                            </span>
                            <h3 className="text-base sm:text-lg font-bold text-[#262626] font-mono mt-0.5">
                              {bl.blCode}
                            </h3>
                            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                              Client: <span className="font-mono font-semibold text-[#262626]">{bl.clientCode}</span>
                              {bl.soCode && (
                                <>
                                  <span className="mx-1.5">·</span>
                                  SO: <span className="font-mono font-semibold text-[#262626]">{bl.soCode}</span>
                                </>
                              )}
                            </p>
                          </div>
                          <span className="text-[11px] text-[#8C8C8C]">
                            Tanggal BL:{' '}
                            <strong className="text-[#262626]">
                              {formatIndonesianDate(bl.soConfirmedAt || bl.createdAt)}
                            </strong>
                          </span>
                        </div>

                        <div className="p-4 sm:p-5 space-y-4">
                          {bl.status === 'cancelled' && (
                            <div className="p-3.5 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] space-y-1">
                              <strong className="block">Acara Telah Dibatalkan</strong>
                              {bl.cancellationReason && <p>Alasan: {bl.cancellationReason}</p>}
                              <p className="text-[11px]">
                                Kebijakan: {getRefundPolicyLabel(bl.refundPolicy, bl.refundPercent)} · Refund:{' '}
                                <strong>{formatRupiah(bl.refundAmount || 0)}</strong>
                                {bl.refundExpenseCode ? ` · No. Pengeluaran: ${bl.refundExpenseCode}` : ''}
                                {bl.refundReceiptCode ? ` · Kuitansi Kas: ${bl.refundReceiptCode}` : ''}
                                {bl.refundBankRef ? ` · Ref Bank: ${bl.refundBankRef}` : ''}
                              </p>
                              {(bl.refundAmount || 0) > 0 && !bl.refundReceiptCode && (
                                <p className="text-[11px] font-semibold text-[#AD6800]">
                                  Menunggu upload bukti transfer &amp; referensi bank pada nomor {bl.refundExpenseCode || 'CR'} di menu Pengeluaran.
                                </p>
                              )}
                            </div>
                          )}

                          {isPendingCancel && (
                            <div className="p-3.5 rounded-xl bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] flex flex-wrap items-center justify-between gap-2">
                              <span>
                                Pengajuan pembatalan oleh <strong>{bl.cancellationRequest?.requestedBy}</strong> sedang menunggu approval Owner.
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveTab('approvals')}
                                className="px-2.5 py-1 rounded bg-[#D48806] text-white font-semibold text-[11px]"
                              >
                                Buka Approval
                              </button>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1]">
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Klien, Pasangan &amp; Ortu</span>
                              <span className="font-semibold text-[#262626] block">
                                {bl.clientName}{bl.partnerName ? ` & ${bl.partnerName}` : ''}
                              </span>
                              {bl.parentsName && <span className="text-slate-600 block">Ortu: {bl.parentsName}</span>}
                              <a
                                href={`https://wa.me/${bl.clientPhone}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#389E0D] hover:underline block"
                              >
                                +{bl.clientPhone}
                              </a>
                              {bl.socialMediaHandle && (
                                <span className="text-[11px] text-[#8C8C8C] block">Media Sosial: {bl.socialMediaHandle}</span>
                              )}
                            </div>
                            <div>
                              <span className="text-[10px] text-[#8C8C8C] uppercase block">Jadwal &amp; Lokasi Acara</span>
                              <span className="font-semibold text-[#262626] block">{formatIndonesianDate(bl.eventDate)}</span>
                              <span className="text-[#595959] block">
                                {bl.akadTime ? `Akad Nikah: ${bl.akadTime} ${getTenantTimezoneAbbr(profile)} · ` : ''}Tim: {bl.eventTime} {getTenantTimezoneAbbr(profile)}
                              </span>
                              <span className="text-slate-600 block">{bl.eventLocation}</span>
                              {bl.estimatedDistanceKm !== undefined && (
                                <span className="text-[11px] text-[#0958D9] font-semibold tabular-nums block mt-0.5">
                                  Estimasi jarak ± {formatDistanceKm(bl.estimatedDistanceKm)}{profile.city ? ` dari ${profile.city}` : ''}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="p-4 bg-white rounded-xl border border-[#E6EBF1] space-y-2.5">
                            <div className="flex justify-between gap-2">
                              <span className="text-[#8C8C8C]">{blCatLabel ? 'Kategori & Paket' : 'Paket Layanan'}</span>
                              <span className="font-semibold text-[#262626] text-right">
                                {blCatLabel ? `${blCatLabel} · ` : ''}{bl.serviceName}
                              </span>
                            </div>
                            {(bl.decorEventType || bl.decorWidthMeters) && (
                              <div className="flex justify-between gap-2">
                                <span className="text-[#8C8C8C]">Dekorasi &amp; Lebar</span>
                                <span className="font-medium text-[#262626]">
                                  {bl.decorEventType || '-'}{bl.decorWidthMeters ? ` · ${bl.decorWidthMeters} meter` : ''}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between gap-2">
                              <span className="text-[#8C8C8C]">Layanan Tambahan</span>
                              <span className="text-[#262626]">{blBreak.extraMakeupCount} orang</span>
                            </div>
                            {(bl.estimatedGuests || 0) > 0 && (
                              <div className="flex justify-between gap-2">
                                <span className="text-[#8C8C8C]">Estimasi Tamu</span>
                                <span className="text-[#262626] tabular-nums">
                                  {(bl.estimatedGuests || 0).toLocaleString('id-ID')} orang
                                </span>
                              </div>
                            )}
                            {blCatLabel && blCat === 'both' && blBreak.decorAmount > 0 && blBreak.makeupAmount > 0 && (
                              <div className="flex justify-between gap-2 text-[11px] text-slate-600">
                                <span>Rincian Kategori</span>
                                <span className="tabular-nums">
                                  Decor {formatRupiah(blBreak.decorAmount)} · Makeup {formatRupiah(blBreak.makeupAmount)}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between font-bold text-sm text-[#262626]">
                              <span>Total Nilai Penjualan (Netto)</span>
                              <span className="tabular-nums">{formatRupiah(bl.totalPrice)}</span>
                            </div>
                            {bl.status !== 'cancelled' && (
                              <div className="pt-2 border-t border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] text-[#8C8C8C]">Status Jadwal Booking List</span>
                                <select
                                  value={bl.status}
                                  onChange={(e) => {
                                    const nextStatus = e.target.value as Booking['status'];
                                    onUpdateBookingStatus(bl.id, nextStatus);
                                    setSelectedBookingListDetail({ ...bl, status: nextStatus });
                                  }}
                                  className="px-2 py-1 text-xs border border-[#E6EBF1] rounded-md bg-[#FAFAFA] text-slate-800"
                                >
                                  <option value="confirmed">Terkonfirmasi</option>
                                  <option value="reminder_sent">Reminder Terkirim</option>
                                  <option value="completed">Acara Selesai</option>
                                </select>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedRundownBooking(bl)}
                              className="px-3 py-2 text-xs font-medium text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] rounded-lg inline-flex items-center gap-1.5"
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>Atur Rundown Hari-H</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReminderModalBooking(bl);
                                setSelectedReminderType('reminder_h3');
                                setReminderDispatchStatus('');
                              }}
                              className="px-3 py-2 text-xs font-medium text-[#389E0D] bg-[#F6FFED] hover:bg-[#D9F7BE] border border-[#B7EB8F] rounded-lg inline-flex items-center gap-1.5"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Kirim Pengingat WA</span>
                            </button>
                          </div>

                          {bl.inCode ? (
                            <div className="p-3.5 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-[#389E0D]">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>
                                  Invoice telah terbit: <strong className="font-mono">{bl.inCode}</strong>
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedInvoiceBooking(bl)}
                                className="px-3 py-1.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium inline-flex items-center gap-1"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Print Faktur</span>
                              </button>
                            </div>
                          ) : bl.status !== 'cancelled' ? (
                            <button
                              type="button"
                              onClick={() => handleConfirmBookingToInvoice(bl)}
                              className="w-full py-2.5 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
                            >
                              <FileText className="w-4 h-4" />
                              <span>Konfirmasi &amp; Buat Invoice (Terbitkan Kode IN)</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-4">
                    <AdminFilterToolbar
                      showDateRange
                      dateLabel="Rentang Tgl BL"
                      dateFrom={tableDateFrom}
                      dateTo={tableDateTo}
                      onDateFromChange={(v) => {
                        setTableDateFrom(v);
                        setTablePage(1);
                      }}
                      onDateToChange={(v) => {
                        setTableDateTo(v);
                        setTablePage(1);
                      }}
                      searchValue={bookingSearch}
                      onSearchChange={(v) => {
                        setBookingSearch(v);
                        setTablePage(1);
                      }}
                      searchPlaceholder="Cari Kode BL, Client, Pasangan, atau Layanan..."
                      filters={
                        <>
                          {hasActiveBLCategories && (
                            <select
                              value={activeBLFilter}
                              onChange={(e) => {
                                setSalesCategoryFilter(e.target.value);
                                setTablePage(1);
                              }}
                              className={ADMIN_SELECT_CLS}
                              aria-label="Filter Kategori Booking List"
                            >
                              {blCategoryOptions.map((catOpt) => (
                                <option key={catOpt.id} value={catOpt.id}>
                                  {catOpt.label}
                                </option>
                              ))}
                            </select>
                          )}
                          <select
                            value={bookingFilterStatus}
                            onChange={(e) => {
                              setBookingFilterStatus(e.target.value);
                              setTablePage(1);
                            }}
                            className={ADMIN_SELECT_CLS}
                            aria-label="Filter Status Booking List"
                          >
                            <option value="all">Semua Status</option>
                            <option value="confirmed">Terkonfirmasi</option>
                            <option value="reminder_sent">Reminder</option>
                            <option value="completed">Selesai</option>
                            <option value="cancelled">Dibatalkan</option>
                          </select>
                        </>
                      }
                      pageSize={tablePageSize}
                      onPageSizeChange={(size) => {
                        setTablePageSize(size);
                        setTablePage(1);
                      }}
                      hasActiveFilters={hasBlFilters}
                      onReset={() => {
                        setTableDateFrom('');
                        setTableDateTo('');
                        setBookingSearch('');
                        setSalesCategoryFilter('all');
                        setBookingFilterStatus('all');
                        setTablePage(1);
                      }}
                    />

                    {currentUser.role === 'Super Admin' && authToken && selectedBlIds.length > 0 && (
                      <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-xs flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#CF1322] font-medium">
                          <strong>{selectedBlIds.length}</strong> Booking List (BL) dipilih.
                          Pembayaran, refund, dan mutasi kas yang terhubung akan ikut dibersihkan.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedBlIds([])}
                            className="h-8 px-3 rounded-lg border border-[#FFA39E] bg-white hover:bg-[#FFF1F0] text-[#CF1322] font-medium transition-colors"
                          >
                            Batal Pilih
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setRowResetTarget({
                                bookingIds: selectedBlIds,
                                contextLabel: 'Booking List (BL)',
                                previewCodes: bookings
                                  .filter((item) => selectedBlIds.includes(item.id))
                                  .map((item) => item.blCode || item.soCode || item.bookingCode),
                              })
                            }
                            className="h-8 px-3 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset Pilihan ({selectedBlIds.length}) · Super Admin</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Booking List Table */}
                    <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[13px] text-[#262626]">
                          <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                            <tr>
                              {currentUser.role === 'Super Admin' && authToken && (
                                <th className="p-3.5 w-10 text-center">
                                  <input
                                    type="checkbox"
                                    aria-label="Pilih semua Booking List di halaman ini"
                                    checked={
                                      pagedBl.pagedItems.length > 0 &&
                                      pagedBl.pagedItems.every((item) =>
                                        selectedBlIds.includes(item.id)
                                      )
                                    }
                                    onChange={(e) => {
                                      const pageIds = pagedBl.pagedItems.map((item) => item.id);
                                      if (e.target.checked) {
                                        setSelectedBlIds((prev) =>
                                          Array.from(new Set([...prev, ...pageIds]))
                                        );
                                      } else {
                                        setSelectedBlIds((prev) =>
                                          prev.filter((id) => !pageIds.includes(id))
                                        );
                                      }
                                    }}
                                    className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                                  />
                                </th>
                              )}
                              <th className="p-3.5 w-12">No</th>
                              <th className="p-3.5">Kode Client</th>
                              <th className="p-3.5">Kode BL</th>
                              <th className="p-3.5">Tanggal</th>
                              <th className="p-3.5">Nama Client</th>
                              <th className="p-3.5">Status</th>
                              <th className="p-3.5 text-right">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F0F0F0]">
                            {pagedBl.pagedItems.map((b, idx) => {
                              const isPendingCancel =
                                b.cancellationRequest?.status === 'pending' &&
                                b.status !== 'cancelled';
                              const isRowSelected = selectedBlIds.includes(b.id);
                              return (
                                <tr
                                  key={b.id}
                                  className={
                                    isRowSelected
                                      ? 'bg-[#FFF1F0]/45 hover:bg-[#FFF1F0]/70 transition-colors'
                                      : 'hover:bg-[#FAFAFA] transition-colors'
                                  }
                                >
                                  {currentUser.role === 'Super Admin' && authToken && (
                                    <td className="p-3.5 w-10 text-center">
                                      <input
                                        type="checkbox"
                                        aria-label={`Pilih ${b.blCode || b.bookingCode}`}
                                        checked={isRowSelected}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setSelectedBlIds((prev) =>
                                              prev.includes(b.id) ? prev : [...prev, b.id]
                                            );
                                          } else {
                                            setSelectedBlIds((prev) =>
                                              prev.filter((id) => id !== b.id)
                                            );
                                          }
                                        }}
                                        className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                                      />
                                    </td>
                                  )}
                                  <td className="p-3.5 tabular-nums text-[#8C8C8C]">{(pagedBl.startIdx || 1) + idx}</td>
                                  <td className="p-3.5 font-mono font-medium text-slate-800 tabular-nums whitespace-nowrap">
                                    {b.clientCode || '-'}
                                  </td>
                                  <td className="p-3.5 font-mono font-semibold text-[#262626] tabular-nums whitespace-nowrap">
                                    {b.blCode}
                                  </td>
                                  <td className="p-3.5 tabular-nums whitespace-nowrap">
                                    {formatIndonesianDate(b.soConfirmedAt || b.createdAt)}
                                  </td>
                                  <td className="p-3.5 font-semibold text-[#262626]">
                                    {b.clientName}
                                  </td>
                                  <td className="p-3.5 whitespace-nowrap">
                                    {b.status === 'cancelled' ? (
                                      <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]">
                                        Dibatalkan
                                      </span>
                                    ) : isPendingCancel ? (
                                      <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]">
                                        Menunggu Approval
                                      </span>
                                    ) : b.inCode ? (
                                      <span className="text-xs font-medium text-[#389E0D]">
                                        Invoice Terbit
                                      </span>
                                    ) : b.status === 'completed' ? (
                                      <span className="text-xs font-medium text-[#389E0D]">
                                        Acara Selesai
                                      </span>
                                    ) : (
                                      <span className="text-xs font-medium text-[#595959]">
                                        Terkonfirmasi
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-3.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedBookingListDetail(b)}
                                        className="p-1.5 text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] border border-[#E6EBF1] rounded-lg transition-colors"
                                        title="Detail Booking List"
                                        aria-label={`Detail ${b.blCode}`}
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingBookingData({ ...b })}
                                        className="p-1.5 text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE0FF] border border-[#91CAFF] rounded-lg transition-colors"
                                        title="Edit Booking List"
                                        aria-label={`Edit ${b.blCode}`}
                                      >
                                        <Edit className="w-3.5 h-3.5" />
                                      </button>
                                      {b.status !== 'cancelled' && (
                                        <button
                                          type="button"
                                          onClick={() => setCancellingBooking(b)}
                                          className="p-1.5 text-[#CF1322] bg-[#FFF1F0] hover:bg-[#FFCCC7] border border-[#FFA39E] rounded-lg transition-colors"
                                          title={isPendingCancel ? 'Lihat Status Pembatalan' : 'Batalkan Acara'}
                                          aria-label={`Batalkan ${b.blCode}`}
                                        >
                                          <Ban className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                            {bookingListRows.length === 0 && (
                              <tr>
                                <td
                                  colSpan={currentUser.role === 'Super Admin' && authToken ? 8 : 7}
                                  className="p-8 text-center text-[#8C8C8C]"
                                >
                                  Belum ada Booking List terkonfirmasi untuk filter ini.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      <AdminPaginationFooter
                        totalItems={bookingListRows.length}
                        startIdx={pagedBl.startIdx}
                        endIdx={pagedBl.endIdx}
                        currentPage={pagedBl.currentPage}
                        totalPages={pagedBl.totalPages}
                        onPageChange={setTablePage}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* TAB: APPROVAL PEMBATALAN & REFUND */}
              {effectiveTab === 'approvals' && currentUser && (
                <ApprovalsPanel
                  bookings={bookings}
                  paymentTransactions={paymentTransactions}
                  cashAccounts={cashAccounts}
                  expenses={expenses || []}
                  currentUser={currentUser}
                  authToken={authToken}
                  onBookingUpdated={(updated) => onUpdateBooking?.(updated)}
                  onNavigateExpenses={() => {
                    setOpenMenuGroup('payment');
                    setActiveTab('payment-expenses');
                  }}
                  onViewReceipt={(url) => setViewingReceiptUrl(url)}
                />
              )}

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
                  <div className="space-y-4">
                    {/* Interactive Calendar + Selected Day Inspector */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      {/* Left: Monthly Calendar Grid */}
                      <div className="lg:col-span-8 bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
                        <div className="p-4 border-b border-[#E6EBF1] flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="font-sans text-lg sm:text-xl font-semibold tracking-tight text-[#262626]">
                              {monthNames[calMonth]} {calYear}
                            </h3>
                            <p className="text-xs text-slate-600 mt-0.5">
                              Menampilkan jadwal acara yang sudah terkonfirmasi dari menu Penjualan (Booking List).
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                setCalendarMonth(new Date(calYear, calMonth - 1, 1))
                              }
                              className="p-2 border border-[#E6EBF1] rounded-lg text-slate-600 hover:text-[#1677FF] hover:bg-[#FAFAFA] transition-colors"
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
                              className="px-3 py-1.5 border border-[#E6EBF1] rounded-lg text-[#595959] hover:text-[#1677FF] hover:bg-[#FAFAFA] font-medium transition-colors"
                            >
                              Hari Ini
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCalendarMonth(new Date(calYear, calMonth + 1, 1))
                              }
                              className="p-2 border border-[#E6EBF1] rounded-lg text-slate-600 hover:text-[#1677FF] hover:bg-[#FAFAFA] transition-colors"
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
                                className="text-center text-[10px] font-semibold uppercase tracking-wider text-[#8C8C8C] py-1"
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
                                    className="min-h-[76px] sm:min-h-[92px] rounded-lg bg-[#FAFAFA]/60 border border-[#F0F0F0]"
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
                                      ? 'border-[#1677FF] bg-[#FAFAFA] ring-1 ring-[#1677FF]/20'
                                      : dayBlock
                                      ? 'border-[#FFA39E] bg-rose-50/40 hover:border-rose-300'
                                      : dayBookings.length > 0
                                      ? 'border-[#B7EB8F] bg-[#F6FFED]/60 hover:border-[#95DE64]'
                                      : 'border-[#E6EBF1] bg-white hover:border-[#91CAFF] hover:bg-[#FAFAFA]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between w-full gap-1">
                                    <span
                                      className={`text-xs tabular-nums font-semibold ${
                                        isToday
                                          ? 'w-5 h-5 rounded-full bg-[#1677FF] text-white inline-flex items-center justify-center text-[11px]'
                                          : 'text-slate-800'
                                      }`}
                                    >
                                      {dayNum}
                                    </span>

                                    {dayBookings.length > 0 && (
                                      <span className="text-[10px] font-semibold tabular-nums text-[#389E0D] bg-[#F6FFED] px-1.5 py-0.5 rounded">
                                        {dayBookings.length}
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-1 space-y-1 w-full overflow-hidden">
                                    {dayBlock && (
                                      <div className="text-[10px] font-medium text-[#CF1322] bg-rose-100/70 px-1.5 py-0.5 rounded truncate">
                                        Diblokir
                                      </div>
                                    )}

                                    {dayBookings.slice(0, 2).map((b) => (
                                      <div
                                        key={b.id}
                                        className="text-[10px] leading-tight px-1.5 py-0.5 rounded bg-[#F6FFED] text-[#237804] truncate"
                                        title={`${b.eventTime} ${getTenantTimezoneAbbr(profile)} · ${b.clientName} (${b.blCode || b.bookingCode})`}
                                      >
                                        <span className="font-mono font-semibold">{b.eventTime}</span>{' '}
                                        <span className="hidden sm:inline">{b.clientName}</span>
                                      </div>
                                    ))}

                                    {dayBookings.length > 2 && (
                                      <span className="block text-[9px] text-[#8C8C8C] font-medium pl-1">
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
                        <div className="px-4 py-3 bg-[#FAFAFA] border-t border-[#E6EBF1] flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-[#D9F7BE] border border-[#95DE64] inline-block" />
                            <span>Jadwal Terkonfirmasi (Penjualan / BL)</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-rose-200 border border-rose-400 inline-block" />
                            <span>Tanggal Diblokir / Libur</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-white border border-[#1677FF] inline-block" />
                            <span>Tanggal Dipilih</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Selected Date Detail & Block Form */}
                      <div className="lg:col-span-4 space-y-4">
                        {/* Selected Date Inspector */}
                        <div className="bg-white p-4 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3">
                          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#F0F0F0]">
                            <div>
                              <span className="text-[11px] uppercase tracking-wider font-bold text-slate-600 block">
                                Detail Tanggal Dipilih
                              </span>
                              <h4 className="font-sans text-lg font-semibold tracking-tight text-[#262626] mt-0.5">
                                {formatIndonesianDate(selectedCalendarDate)}
                              </h4>
                            </div>

                            {!selectedDayBlock && (
                              <button
                                type="button"
                                onClick={() => setBlockDate(selectedCalendarDate)}
                                className="px-2.5 py-1 text-[11px] font-medium text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] rounded-md transition-colors whitespace-nowrap"
                              >
                                Blokir Tanggal
                              </button>
                            )}
                          </div>

                          {selectedDayBlock && (
                            <div className="p-3 bg-[#FFF1F0] border border-[#FFA39E] rounded-lg text-xs flex items-start justify-between gap-2">
                              <div>
                                <span className="font-semibold text-[#A8071A] block">
                                  Tanggal Diblokir
                                </span>
                                <span className="text-[#CF1322] text-[11px]">
                                  {selectedDayBlock.reason}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveScheduleBlock(selectedDayBlock.date)}
                                className="text-[11px] font-medium text-[#CF1322] underline hover:no-underline shrink-0"
                              >
                                Buka Blokir
                              </button>
                            </div>
                          )}

                          {selectedDayBookings.length > 0 ? (
                            <div className="space-y-3">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8C8C8C] block">
                                Jadwal Terkonfirmasi ({selectedDayBookings.length})
                              </span>

                              {selectedDayBookings.map((b) => (
                                <div
                                  key={b.id}
                                  className="p-3.5 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] space-y-2 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono font-semibold text-[#262626]">
                                      {b.blCode || b.bookingCode}
                                    </span>
                                    <span className="text-[11px] font-medium text-[#389E0D]">
                                      {b.inCode ? `Invoice ${b.inCode}` : 'Terkonfirmasi'}
                                    </span>
                                  </div>

                                  <div>
                                    <p className="font-semibold text-[#262626]">{b.clientName}</p>
                                    <p className="text-[11px] text-slate-600">{b.serviceName}</p>
                                  </div>

                                  <div className="text-[11px] text-[#8C8C8C] space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <Clock className="w-3 h-3 text-[#8C8C8C] shrink-0" />
                                      <span>Mulai Rias {b.eventTime} {getTenantTimezoneAbbr(profile)}</span>
                                    </div>
                                    <div className="flex items-start gap-1.5">
                                      <MapPin className="w-3 h-3 text-[#8C8C8C] shrink-0 mt-0.5" />
                                      <span className="leading-snug">{b.eventLocation}</span>
                                    </div>
                                  </div>

                                  <div className="pt-2 border-t border-[#E6EBF1] flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenOrderDetail(b)}
                                      className="px-2.5 py-1 bg-white hover:bg-[#F5F5F5] border border-[#E6EBF1] rounded-md text-[11px] font-medium text-slate-800 inline-flex items-center gap-1"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Detail BL</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedRundownBooking(b)}
                                      className="px-2.5 py-1 bg-white hover:bg-[#F5F5F5] border border-[#E6EBF1] rounded-md text-[11px] font-medium text-slate-800 inline-flex items-center gap-1"
                                    >
                                      <Clock className="w-3 h-3" />
                                      <span>Rundown</span>
                                    </button>
                                    {b.inCode && (
                                      <button
                                        type="button"
                                        onClick={() => setSelectedInvoiceBooking(b)}
                                        className="px-2.5 py-1 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-md text-[11px] font-medium inline-flex items-center gap-1"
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
                              <div className="py-5 px-3 text-center rounded-xl bg-[#FAFAFA] border border-dashed border-[#E6EBF1] text-xs text-[#8C8C8C]">
                                Tidak ada jadwal terkonfirmasi pada tanggal ini. Slot masih tersedia.
                              </div>
                            )
                          )}
                        </div>

                        {/* Add Block Form */}
                        <div className="bg-white p-4 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3">
                          <div>
                            <h3 className="font-sans text-sm font-semibold tracking-tight text-[#262626]">
                              Blokir Tanggal / Hari Libur Operasional
                            </h3>
                            <p className="text-[11px] text-[#8C8C8C] leading-relaxed mt-0.5">
                              Tanggal yang diblokir tidak akan bisa dipilih oleh klien saat pemesanan.
                            </p>
                          </div>

                          <form onSubmit={handleAddBlock} className="space-y-3 text-xs">
                            <div>
                              <label className="block font-semibold text-[#595959] mb-1">
                                Pilih Tanggal *
                              </label>
                              <input
                                type="date"
                                required
                                min={todayKey}
                                value={blockDate}
                                onChange={(e) => setBlockDate(e.target.value)}
                                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block font-semibold text-[#595959] mb-1">
                                Alasan Blokir / Keterangan *
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="Contoh: Full Booked Luar Kota / Libur Operasional"
                                value={blockReason}
                                onChange={(e) => setBlockReason(e.target.value)}
                                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                              />
                            </div>

                            <button
                              type="submit"
                              className="w-full py-2 bg-[#1677FF] text-white rounded-lg hover:bg-[#0958D9] font-medium transition-colors"
                            >
                              Simpan Blokir Tanggal
                            </button>
                          </form>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Section: Confirmed Schedules List + Active Block List */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      {/* Confirmed Schedules Table */}
                      {(() => {
                        const pagedSchedules = paginateList(confirmedSchedules, tablePageSize, tablePage);
                        return (
                      <div className="lg:col-span-8 bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
                        <div className="p-4 border-b border-[#E6EBF1] flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                              Daftar Jadwal Terkonfirmasi dari Penjualan ({confirmedSchedules.length})
                            </h4>
                            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                              Klik tanggal acara untuk menyorot jadwal langsung di kalender atas.
                            </p>
                          </div>
                          <label className="inline-flex items-center gap-1.5 text-xs text-[#595959] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg h-8 px-2.5 transition-colors">
                            <span className="text-[11px] font-medium text-[#8C8C8C] whitespace-nowrap">
                              Tampilkan
                            </span>
                            <select
                              value={String(tablePageSize)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setTablePageSize(raw === 'all' ? 'all' : (Number(raw) as PageSizeOption));
                                setTablePage(1);
                              }}
                              aria-label="Jumlah jadwal per halaman"
                              className="bg-transparent text-xs font-semibold text-[#262626] focus:outline-none cursor-pointer pr-0.5 tabular-nums"
                            >
                              <option value="10">10</option>
                              <option value="25">25</option>
                              <option value="50">50</option>
                              <option value="all">Semua</option>
                            </select>
                          </label>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[13px] text-[#262626]">
                            <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                              <tr>
                                <th className="p-3.5 w-10">No</th>
                                <th className="p-3.5">Tanggal &amp; Jam</th>
                                <th className="p-3.5">Kode BL / Client</th>
                                <th className="p-3.5">Klien &amp; Layanan</th>
                                <th className="p-3.5">Status</th>
                                <th className="p-3.5 text-right">Aksi</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F0F0F0]">
                              {pagedSchedules.pagedItems.map((b, idx) => (
                                <tr
                                  key={b.id}
                                  className={`hover:bg-[#FAFAFA] transition-colors ${
                                    selectedCalendarDate === b.eventDate ? 'bg-[#FAFAFA]' : ''
                                  }`}
                                >
                                  <td className="p-3.5 tabular-nums text-[#8C8C8C]">{(pagedSchedules.startIdx || 1) + idx}</td>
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
                                      <span className="font-semibold text-[#262626] block">
                                        {formatIndonesianDate(b.eventDate)}
                                      </span>
                                      <span className="text-[11px] text-[#8C8C8C]">
                                        {b.eventTime} {getTenantTimezoneAbbr(profile)}
                                      </span>
                                    </button>
                                  </td>
                                  <td className="p-3.5 font-mono tabular-nums">
                                    <span className="font-semibold text-[#262626] block">
                                      {b.blCode || b.bookingCode}
                                    </span>
                                    <span className="text-[11px] text-[#8C8C8C]">
                                      {b.clientCode || '-'}
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    <span className="font-semibold text-[#262626] block">
                                      {b.clientName}
                                    </span>
                                    <span className="text-[11px] text-[#8C8C8C] block">
                                      {b.serviceName}
                                    </span>
                                  </td>
                                  <td className="p-3.5">
                                    <span className="text-xs font-medium text-[#389E0D] block">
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
                                      onClick={() => handleOpenOrderDetail(b)}
                                      className="p-2 text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] border border-[#E6EBF1] rounded-lg transition-colors inline-flex items-center gap-1"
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
                                  <td colSpan={6} className="p-8 text-center text-[#8C8C8C]">
                                    Belum ada jadwal terkonfirmasi dari menu Penjualan.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                        <AdminPaginationFooter
                          totalItems={confirmedSchedules.length}
                          startIdx={pagedSchedules.startIdx}
                          endIdx={pagedSchedules.endIdx}
                          currentPage={pagedSchedules.currentPage}
                          totalPages={pagedSchedules.totalPages}
                          onPageChange={setTablePage}
                        />
                      </div>
                        );
                      })()}

                      {/* Active Block List */}
                      <div className="lg:col-span-4 bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
                        <div className="p-4 border-b border-[#E6EBF1]">
                          <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                            Daftar Tanggal Diblokir ({schedule.length})
                          </h4>
                        </div>

                        <div className="divide-y divide-[#F0F0F0] text-xs">
                          {schedule.map((blk) => (
                            <div key={blk.date} className="p-4 flex items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-[#262626]">
                                  {formatIndonesianDate(blk.date)}
                                </span>
                                <span className="block text-[#8C8C8C] text-[11px] mt-0.5">
                                  {blk.reason}
                                </span>
                              </div>
                              <button
                                onClick={() => onRemoveScheduleBlock(blk.date)}
                                className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] rounded-lg hover:bg-[#FFF1F0] transition-colors shrink-0"
                                title="Buka blokir tanggal ini"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}

                          {schedule.length === 0 && (
                            <div className="p-8 text-center text-xs text-[#8C8C8C]">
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
              {effectiveTab === 'packages' && (() => {
                const pkgSearchQ = packageSearch.trim().toLowerCase();
                const filteredPkgs = packages.filter((pkg) => {
                  const divId = pkg.serviceDivision || getPackageDivision(pkg);
                  const matchDiv =
                    packageDivisionFilter === 'all' || divId === packageDivisionFilter;
                  const matchEvent =
                    packageEventFilter === 'all' || pkg.category === packageEventFilter;
                  const matchSearch =
                    !pkgSearchQ ||
                    pkg.name.toLowerCase().includes(pkgSearchQ) ||
                    pkg.description.toLowerCase().includes(pkgSearchQ) ||
                    pkg.inclusions.some((inc) => inc.toLowerCase().includes(pkgSearchQ));
                  return matchDiv && matchEvent && matchSearch;
                });
                const hasPkgFilters = Boolean(
                  packageSearch.trim() || packageDivisionFilter !== 'all' || packageEventFilter !== 'all'
                );
                const pagedPkgs = paginateList(filteredPkgs, tablePageSize, tablePage);

                return (
                <div className="space-y-4">
                  <AdminFilterToolbar
                    searchValue={packageSearch}
                    onSearchChange={(v) => {
                      setPackageSearch(v);
                      setTablePage(1);
                    }}
                    searchPlaceholder="Cari nama paket, deskripsi, atau fasilitas..."
                    filters={
                      <>
                        {serviceCategories.some((cat) => cat.isActive) && (
                          <select
                            value={packageDivisionFilter}
                            onChange={(e) => {
                              setPackageDivisionFilter(e.target.value);
                              setTablePage(1);
                            }}
                            className={ADMIN_SELECT_CLS}
                            aria-label="Filter Kategori Paket"
                          >
                            <option value="all">Semua Kategori</option>
                            {serviceCategories
                              .filter((cat) => cat.isActive)
                              .map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.name}
                                </option>
                              ))}
                          </select>
                        )}
                        {eventTypes.some((ev) => ev.isActive) && (
                          <select
                            value={packageEventFilter}
                            onChange={(e) => {
                              setPackageEventFilter(e.target.value);
                              setTablePage(1);
                            }}
                            className={ADMIN_SELECT_CLS}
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
                        )}
                      </>
                    }
                    pageSize={tablePageSize}
                    onPageSizeChange={(size) => {
                      setTablePageSize(size);
                      setTablePage(1);
                    }}
                    hasActiveFilters={hasPkgFilters}
                    onReset={() => {
                      setPackageSearch('');
                      setPackageDivisionFilter('all');
                      setPackageEventFilter('all');
                      setTablePage(1);
                    }}
                    actions={
                      <button
                        type="button"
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
                          setPkgPrice('');
                          setPkgDpMode('default');
                          setPkgDpPercent(profile.dpPercentage || 30);
                          setPkgDownPaymentMin('');
                          setPkgDuration('');
                          setPkgDescription('');
                          setPkgInclusions(['']);
                          setPkgImage('');
                          setPackageModalOpen(true);
                        }}
                        className="h-9 px-4 text-xs font-medium bg-[#1677FF] text-white rounded-lg hover:bg-[#0958D9] transition-colors inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tambah Paket Baru</span>
                      </button>
                    }
                    actionsRight={
                      <span className="tabular-nums">
                        <strong className="text-[#262626]">{filteredPkgs.length}</strong> paket
                      </span>
                    }
                  />

                  <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px] text-slate-800">
                        <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                          <tr>
                            <th className="p-3.5">Nama Paket</th>
                            <th className="p-3.5">Kategori &amp; Jenis Acara</th>
                            <th className="p-3.5">Harga &amp; DP</th>
                            <th className="p-3.5">Durasi</th>
                            <th className="p-3.5">Fasilitas Utama</th>
                            <th className="p-3.5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0F0F0]">
                          {pagedPkgs.pagedItems.map((pkg) => {
                            const divLabel = getPackageDivisionLabel(pkg, serviceCategories);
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
                                      : `DP Default: ${profile.dpPercentage || 30}%`}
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
                                      onClick={() => {
                                        setEditingPkg(pkg);
                                        setPkgName(pkg.name);
                                        setPkgCategory(pkg.category);
                                        setPkgDivision(pkg.serviceDivision || getPackageDivision(pkg));
                                        setPkgPrice(pkg.price);
                                        if (pkg.downPaymentMin > 0) {
                                          setPkgDpMode('nominal');
                                          setPkgDownPaymentMin(pkg.downPaymentMin);
                                          setPkgDpPercent(
                                            pkg.price > 0
                                              ? Math.min(
                                                  100,
                                                  Math.max(
                                                    1,
                                                    Math.round((pkg.downPaymentMin / pkg.price) * 100)
                                                  )
                                                )
                                              : profile.dpPercentage || 30
                                          );
                                        } else {
                                          setPkgDpMode('default');
                                          setPkgDownPaymentMin('');
                                          setPkgDpPercent(profile.dpPercentage || 30);
                                        }
                                        setPkgDuration(pkg.durationHours > 0 ? pkg.durationHours : '');
                                        setPkgDescription(pkg.description);
                                        setPkgInclusions(pkg.inclusions.length > 0 ? [...pkg.inclusions] : ['']);
                                        setPkgImage(pkg.image || '');
                                        setPkgUploadError('');
                                        setPackageModalOpen(true);
                                      }}
                                      className="p-1.5 text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] rounded-md transition-colors"
                                      title="Ubah Paket"
                                    >
                                      <Edit className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const ok = await confirm({
                                          title: `Hapus Paket "${pkg.name}"?`,
                                          description: 'Paket yang sudah dihapus tidak dapat dikembalikan dan akan hilang dari katalog pelanggan.',
                                          confirmLabel: 'Ya, Hapus',
                                          cancelLabel: 'Tidak',
                                          variant: 'danger',
                                        });
                                        if (!ok) return;
                                        if (pkg.image) {
                                          void deleteR2MediaAsset(pkg.image, {
                                            authToken,
                                            r2PublicDomain: r2PublicDomain || settings.r2PublicDomain,
                                          });
                                        }
                                        onDeletePackage(pkg.id);
                                      }}
                                      className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors"
                                      title="Hapus Paket"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredPkgs.length === 0 && (
                            <tr>
                              <td colSpan={6} className="p-8 text-center text-[#8C8C8C]">
                                {hasPkgFilters
                                  ? 'Tidak ada paket layanan yang cocok dengan filter atau pencarian Anda.'
                                  : 'Belum ada data paket layanan.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <AdminPaginationFooter
                      totalItems={filteredPkgs.length}
                      startIdx={pagedPkgs.startIdx}
                      endIdx={pagedPkgs.endIdx}
                      currentPage={pagedPkgs.currentPage}
                      totalPages={pagedPkgs.totalPages}
                      onPageChange={setTablePage}
                    />
                  </div>
                </div>
                );
              })()}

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

              {/* TAB 4D: ADD-ON LAYANAN */}
              {effectiveTab === 'package-addons' && (
                <PackageAddonsPanel
                  addons={addons}
                  categories={serviceCategories}
                  onSaveAddons={onSaveAddons || ((items) => store.saveAddons(items))}
                />
              )}

              {/* TAB 5: PORTFOLIO (GALLERY) */}
              {effectiveTab === 'portfolio' && (
                <div className="space-y-4">
                  <div className="bg-white rounded-xl border border-[#E6EBF1] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-[#595959] tabular-nums">
                      <strong className="text-[#262626]">{portfolio.length}</strong> foto di galeri
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPortImage('');
                        setPortImages([]);
                        setPortUploadError('');
                        setPortUploadProgress('');
                        setPortfolioModalOpen(true);
                      }}
                      className="h-9 px-4 text-xs font-medium bg-[#1677FF] text-white rounded-lg hover:bg-[#0958D9] transition-colors inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambah Foto</span>
                    </button>
                  </div>

                  {portfolio.length === 0 ? (
                    <div className="bg-white rounded-xl border border-[#E6EBF1] p-12 text-center text-xs text-[#8C8C8C] space-y-3">
                      <ImageIcon className="w-9 h-9 text-[#D9D9D9] mx-auto" />
                      <p>Belum ada foto di galeri.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setPortImage('');
                          setPortImages([]);
                          setPortUploadError('');
                          setPortUploadProgress('');
                          setPortfolioModalOpen(true);
                        }}
                        className="h-9 px-4 rounded-lg bg-[#E6F4FF] text-[#1677FF] font-medium hover:bg-[#BAE0FF] transition-colors inline-flex items-center gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Foto Pertama</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                      {portfolio.map((item) => (
                        <div
                          key={item.id}
                          className="group relative aspect-square bg-[#F5F5F5] rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-[#91CAFF] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewPortfolioItem(item)}
                            className="w-full h-full block focus:outline-none focus:ring-2 focus:ring-[#1677FF] focus:ring-inset"
                            aria-label="Lihat foto"
                          >
                            <img
                              src={item.image}
                              alt={item.title || 'Foto Galeri'}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const ok = await confirm({
                                title: 'Hapus Foto Galeri?',
                                description: 'Foto ini akan dihapus permanen dari galeri.',
                                confirmLabel: 'Ya, Hapus',
                                cancelLabel: 'Tidak',
                                variant: 'danger',
                              });
                              if (!ok) return;
                              if (item.image) {
                                void deleteR2MediaAsset(item.image, {
                                  authToken,
                                  r2PublicDomain: r2PublicDomain || settings.r2PublicDomain,
                                });
                              }
                              if (item.beforeImage) {
                                void deleteR2MediaAsset(item.beforeImage, {
                                  authToken,
                                  r2PublicDomain: r2PublicDomain || settings.r2PublicDomain,
                                });
                              }
                              if (previewPortfolioItem?.id === item.id) {
                                setPreviewPortfolioItem(null);
                              }
                              onDeletePortfolio(item.id);
                            }}
                            className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/55 hover:bg-[#CF1322] text-white flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all backdrop-blur-xs"
                            title="Hapus foto"
                            aria-label="Hapus foto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 6: REVIEWS */}
              {effectiveTab === 'reviews' && (() => {
                const revQ = reviewSearch.trim().toLowerCase();
                const filteredReviews = reviews.filter((rev) => {
                  if (reviewStatusFilter === 'published' && !rev.isPublished) return false;
                  if (reviewStatusFilter === 'hidden' && rev.isPublished) return false;
                  if (reviewRatingFilter !== 'all' && String(rev.rating) !== reviewRatingFilter) return false;
                  if (revQ) {
                    const matchName = rev.clientName.toLowerCase().includes(revQ);
                    const matchComment = rev.comment.toLowerCase().includes(revQ);
                    const matchEvent = (rev.eventType || '').toLowerCase().includes(revQ);
                    if (!matchName && !matchComment && !matchEvent) return false;
                  }
                  return true;
                });
                const hasRevFilters = Boolean(
                  reviewSearch.trim() || reviewStatusFilter !== 'all' || reviewRatingFilter !== 'all'
                );

                return (
                <div className="space-y-4">
                  <AdminFilterToolbar
                    searchValue={reviewSearch}
                    onSearchChange={setReviewSearch}
                    searchPlaceholder="Cari nama klien, isi ulasan, atau jenis acara..."
                    filters={
                      <>
                        <select
                          value={reviewStatusFilter}
                          onChange={(e) => setReviewStatusFilter(e.target.value as 'all' | 'published' | 'hidden')}
                          className={ADMIN_SELECT_CLS}
                          aria-label="Filter Status Ulasan"
                        >
                          <option value="all">Semua Status</option>
                          <option value="published">Tampil di Web</option>
                          <option value="hidden">Disembunyikan</option>
                        </select>
                        <select
                          value={reviewRatingFilter}
                          onChange={(e) => setReviewRatingFilter(e.target.value)}
                          className={ADMIN_SELECT_CLS}
                          aria-label="Filter Rating Ulasan"
                        >
                          <option value="all">Semua Rating</option>
                          <option value="5">5 Bintang</option>
                          <option value="4">4 Bintang</option>
                          <option value="3">3 Bintang</option>
                          <option value="2">2 Bintang</option>
                          <option value="1">1 Bintang</option>
                        </select>
                      </>
                    }
                    hasActiveFilters={hasRevFilters}
                    onReset={() => {
                      setReviewSearch('');
                      setReviewStatusFilter('all');
                      setReviewRatingFilter('all');
                    }}
                    actionsRight={
                      <span className="tabular-nums">
                        <strong className="text-[#262626]">{filteredReviews.length}</strong> ulasan
                      </span>
                    }
                  />

                  {filteredReviews.length === 0 ? (
                    <div className="bg-white rounded-xl border border-[#E6EBF1] p-10 text-center text-xs text-[#8C8C8C] space-y-2.5">
                      <MessageSquare className="w-8 h-8 text-[#D9D9D9] mx-auto" />
                      <p>
                        {hasRevFilters
                          ? 'Tidak ada ulasan pelanggan yang cocok dengan filter atau pencarian ini.'
                          : 'Belum ada ulasan pelanggan yang masuk.'}
                      </p>
                      {hasRevFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewSearch('');
                            setReviewStatusFilter('all');
                            setReviewRatingFilter('all');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#E6F4FF] text-[#1677FF] font-medium hover:bg-[#BAE0FF] transition-colors"
                        >
                          Reset Filter
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredReviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                        >
                          <div className="space-y-1.5 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#262626] text-xs">{rev.clientName}</span>
                              <span className="text-[11px] text-[#FAAD14]">{'★'.repeat(rev.rating)}</span>
                              <span className="text-[11px] text-[#8C8C8C]">({rev.eventType})</span>
                            </div>
                            <p className="text-xs text-[#595959] italic">"{rev.comment}"</p>

                            {rev.adminReply && (
                              <div className="mt-2 p-2.5 bg-[#FAFAFA] rounded-lg text-xs text-slate-600">
                                <span className="font-semibold text-slate-800 block text-[11px]">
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
                                  className="flex-1 px-3 py-1.5 text-xs border border-[#E6EBF1] rounded-lg focus:outline-none"
                                />
                                <button
                                  onClick={() => {
                                    onReplyReview(rev.id, replyText);
                                    setReplyingReviewId(null);
                                    setReplyText('');
                                  }}
                                  className="px-3 py-1.5 bg-[#1677FF] text-white rounded-lg text-xs font-medium"
                                >
                                  Kirim
                                </button>
                                <button
                                  onClick={() => setReplyingReviewId(null)}
                                  className="px-2 py-1.5 text-xs text-[#8C8C8C]"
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
                                  ? 'bg-[#F6FFED] text-[#389E0D] hover:bg-[#D9F7BE]'
                                  : 'bg-[#F5F5F5] text-slate-600 hover:bg-[#E6EBF1]'
                              }`}
                            >
                              {rev.isPublished ? 'Tampil di Web' : 'Disembunyikan'}
                            </button>

                            <button
                              onClick={() => {
                                setReplyingReviewId(rev.id);
                                setReplyText(rev.adminReply || '');
                              }}
                              className="px-2.5 py-1 text-xs text-[#595959] hover:bg-[#F5F5F5] rounded-md"
                            >
                              Balas
                            </button>

                            <button
                              onClick={async () => {
                                const ok = await confirm({
                                  title: `Hapus Ulasan dari "${rev.clientName}"?`,
                                  description: 'Ulasan yang sudah dihapus tidak dapat dikembalikan.',
                                  confirmLabel: 'Ya, Hapus',
                                  cancelLabel: 'Tidak',
                                  variant: 'danger',
                                });
                                if (!ok) return;
                                onDeleteReview(rev.id);
                              }}
                              className="p-1 text-[#8C8C8C] hover:text-[#CF1322] rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                );
              })()}

              {/* TAB 7P: SETTING -> PROFIL & ALAMAT STUDIO */}
              {effectiveTab === 'settings-profile' && canManageSettings && (
                <StudioProfileEditor
                  profile={profile}
                  onSaveProfile={onUpdateProfile}
                  onPreviewHomepage={handleBackToPublic}
                />
              )}

              {/* TAB 7A: SETTING -> HOMEPAGE STUDIO (SECTION BY SECTION) */}
              {effectiveTab === 'settings-homepage' && canManageSettings && (
                <HomepageSettingsEditor
                  homepageConfig={homepageConfig}
                  profile={profile}
                  platformSeo={platformSeo}
                  onSaveHomepageConfig={(cfg) => onUpdateHomepageConfig && onUpdateHomepageConfig(cfg)}
                  onResetHomepageConfig={() => onResetHomepageConfig && onResetHomepageConfig()}
                  onPreviewHomepage={handleBackToPublic}
                  onOpenProfileSettings={() => setActiveTab('settings-profile')}
                />
              )}

              {/* TAB 7B: SUPER ADMIN & OWNER -> MANAJEMEN AKUN & ROLE */}
              {effectiveTab === 'settings-users' && canManageSettings && (
                <UserManagementPanel
                  authToken={authToken}
                  currentUser={currentUser}
                  showUserDirectory={true}
                  activeTenantId={activeTenantIdState}
                  tenants={tenantsList}
                  onProfileUpdated={(updated) => setCurrentUser(updated)}
                  onOpenAccountSecurity={() => {
                    setActiveTab('account-security');
                    setOpenMenuGroup(canManageSettings ? 'setting' : null);
                  }}
                />
              )}

              {/* TAB 7C: SETTING -> WHATSAPP & TEMPLATE PESAN (TERMASUK KONEKSI & OTOMASI FONNTE) */}
              {effectiveTab === 'settings-templates' && canManageSettings && (
                <MessageTemplatesPanel
                  settings={settings}
                  profile={profile}
                  bookings={bookings}
                  authToken={authToken}
                  hasFonnteToken={Boolean(envDiagnostics?.hasFonnteToken)}
                  autoSendConfirmation={autoSendConfirmation}
                  autoSendReminderH3={autoSendReminderH3}
                  autoSendReminderH1={autoSendReminderH1}
                  onChangeAutoSendConfirmation={setAutoSendConfirmation}
                  onChangeAutoSendReminderH3={setAutoSendReminderH3}
                  onChangeAutoSendReminderH1={setAutoSendReminderH1}
                  fonnteStatus={fonnteStatus}
                  fonnteSaveNotice={fonnteSaveNotice}
                  fonnteBusy={fonnteBusy}
                  onSaveFonnteAutomation={handleSaveFonnteAutomation}
                  onTestFonnte={handleTestFonnte}
                  onUpdateSettings={onUpdateSettings}
                  onAddReminderLog={onAddReminderLog}
                  onFonnteGatewayUpdated={refreshIntegrationStatus}
                  isSuperAdmin={currentUser.role === 'Super Admin'}
                  providerFonnteTokenMasked={
                    currentUser.role === 'Super Admin'
                      ? envDiagnostics?.providerFonnteTokenMasked
                      : undefined
                  }
                />
              )}

              {/* TAB 7C-2: SETTING -> TAMPILAN DOKUMEN STUDIO (OVERRIDE PER TENANT) */}
              {effectiveTab === 'settings-documents' && canManageSettings && (
                <DocumentCustomizerPanel
                  authToken={authToken}
                  isSuperAdmin={currentUser.role === 'Super Admin'}
                  activeTenantId={activeTenantIdState}
                  tenantsList={tenantsList}
                  profile={profile}
                  settings={settings}
                  globalDocumentTemplates={globalDocumentTemplates}
                  bookings={bookings}
                  cashAccounts={cashAccounts}
                  paymentTransactions={paymentTransactions}
                  serviceCategories={serviceCategories}
                  onSaveSettings={onUpdateSettings}
                  onSaveProfile={onUpdateProfile}
                  defaultScope="tenant"
                  lockTenantScope={true}
                />
              )}

              {/* TAB LANGGANAN TENANT: LAYANAN AKTIF / UPGRADE & PAKET / TAGIHAN / RIWAYAT / KONTRAK */}
              {(effectiveTab === 'settings-subscription' ||
                effectiveTab === 'subscription-active' ||
                effectiveTab === 'subscription-packages' ||
                effectiveTab === 'subscription-bills' ||
                effectiveTab === 'subscription-history' ||
                effectiveTab === 'subscription-contract') &&
                canManageSettings && (
                  <TenantSubscriptionPanel
                    authToken={authToken}
                    currentUser={currentUser}
                    activeTenantId={activeTenantIdState}
                    section={
                      effectiveTab === 'subscription-packages'
                        ? 'packages'
                        : effectiveTab === 'subscription-bills'
                        ? 'bills'
                        : effectiveTab === 'subscription-history'
                        ? 'history'
                        : effectiveTab === 'subscription-contract'
                        ? 'contract'
                        : 'active'
                    }
                    onNavigateSection={(sec) => {
                      const nextMap: Record<'active' | 'packages' | 'bills' | 'history' | 'contract', TabType> = {
                        active: 'subscription-active',
                        packages: 'subscription-packages',
                        bills: 'subscription-bills',
                        history: 'subscription-history',
                        contract: 'subscription-contract',
                      };
                      setActiveTab(nextMap[sec]);
                    }}
                    onSubscribed={(updated) => {
                      setTenantsList((prev) =>
                        prev.some((t) => t.id === updated.id)
                          ? prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t))
                          : [...prev, updated]
                      );
                    }}
                  />
                )}

              {/* TAB 7D: SUPER ADMIN -> DASHBOARD TENANT & MULTI-DOMAIN */}
              {effectiveTab === 'settings-tenants' && currentUser.role === 'Super Admin' && (
                <TenantManagementPanel
                  authToken={authToken}
                  activeTenantId={activeTenantIdState}
                  onSwitchTenant={handleSwitchTenant}
                  onTenantsChanged={setTenantsList}
                />
              )}

              {/* TAB 7E: SUPER ADMIN -> LAYANAN (SERVICE PAKET BULANAN & TAHUNAN UNTUK TENANT) */}
              {effectiveTab === 'super-admin-services' && currentUser.role === 'Super Admin' && (
                <GlobalServicesPanel authToken={authToken} />
              )}

              {/* TAB 7F: SUPER ADMIN -> INVOICE LANGGANAN TENANT (SUB) */}
              {effectiveTab === 'super-admin-invoices' && currentUser.role === 'Super Admin' && (
                <SubscriptionOrdersPanel
                  authToken={authToken}
                  onActivated={(updatedTenant) => {
                    if (!updatedTenant) return;
                    setTenantsList((prev) =>
                      prev.some((t) => t.id === updatedTenant.id)
                        ? prev.map((t) =>
                            t.id === updatedTenant.id ? { ...t, ...updatedTenant } : t
                          )
                        : [...prev, updatedTenant]
                    );
                  }}
                />
              )}

              {/* TAB 7G: SUPER ADMIN -> LIST KONTRAK & VERIFIKASI TANDA TANGAN OWNER */}
              {effectiveTab === 'super-admin-contracts' && currentUser.role === 'Super Admin' && (
                <SuperAdminContractsPanel authToken={authToken || ''} />
              )}

              {/* TAB 7H: SUPER ADMIN -> CUSTOM TAMPILAN DOKUMEN GLOBAL & PER TENANT */}
              {effectiveTab === 'super-admin-customizer' && currentUser.role === 'Super Admin' && (
                <DocumentCustomizerPanel
                  authToken={authToken}
                  isSuperAdmin={true}
                  activeTenantId={activeTenantIdState}
                  tenantsList={tenantsList}
                  profile={profile}
                  settings={settings}
                  globalDocumentTemplates={globalDocumentTemplates}
                  bookings={bookings}
                  cashAccounts={cashAccounts}
                  paymentTransactions={paymentTransactions}
                  serviceCategories={serviceCategories}
                  onSaveSettings={onUpdateSettings}
                  onSaveProfile={onUpdateProfile}
                  defaultScope="global"
                />
              )}

              {/* TAB: STANDALONE CHANGELOG SISTEM (Read-only for non-Super Admin) */}
              {effectiveTab === 'settings-changelog' && (
                <div className="space-y-3">
                  {changelogSaveNotice && (
                    <div
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                        changelogSaveNotice.type === 'success'
                          ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                          : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
                      }`}
                    >
                      <span>{changelogSaveNotice.text}</span>
                      <button
                        type="button"
                        onClick={() => setChangelogSaveNotice(null)}
                        className="text-current opacity-70 hover:opacity-100"
                        aria-label="Tutup notifikasi"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <ChangelogPanel
                    changelogs={settings.changelogs || []}
                    onSaveChangelogs={async (updated) => {
                      if (currentUser.role !== 'Super Admin') return;
                      const previous = settings;
                      const nextSettings = { ...settings, changelogs: updated };
                      onUpdateSettings(nextSettings);
                      setChangelogSaveNotice(null);
                      try {
                        const res = await fetch('/api/integrations/config', {
                          method: 'PUT',
                          credentials: 'same-origin',
                          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
                          body: JSON.stringify({ changelogs: updated }),
                        });
                        const json = await res.json().catch(() => ({}));
                        if (!res.ok) {
                          onUpdateSettings(previous);
                          setChangelogSaveNotice({
                            type: 'error',
                            text: String(
                              json?.error ||
                                'Gagal menyimpan changelog ke server. Pastikan koneksi database aktif.'
                            ),
                          });
                          return;
                        }
                        if (json?.config?.changelogs) {
                          onUpdateSettings({ ...nextSettings, changelogs: json.config.changelogs });
                        }
                        setChangelogSaveNotice({
                          type: 'success',
                          text: 'Changelog berhasil disimpan ke server.',
                        });
                        setTimeout(() => setChangelogSaveNotice(null), 3500);
                      } catch {
                        onUpdateSettings(previous);
                        setChangelogSaveNotice({
                          type: 'error',
                          text: 'Gagal menghubungi server saat menyimpan changelog.',
                        });
                      }
                    }}
                    canManage={currentUser.role === 'Super Admin'}
                  />
                </div>
              )}

              {effectiveTab === 'settings' && currentUser.role === 'Super Admin' && (
                <div className="max-w-4xl space-y-4">
                  {/* Platform Default SEO & Share Image */}
                  <PlatformSeoSettingsCard
                    authToken={authToken}
                    initialConfig={platformSeo}
                    onUpdated={(next) => {
                      store.setPlatformSeo(next);
                      setPlatformSeo(next);
                    }}
                  />

                  {/* Supabase Section */}
                  <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight">
                        <Database className="w-4 h-4 text-[#389E0D]" />
                        <span>Database Server &amp; Supabase</span>
                      </div>
                      <span className="text-[11px] font-medium text-[#389E0D] bg-[#F6FFED] border border-[#B7EB8F] px-2.5 py-1 rounded-md">
                        Direct Database PostgreSQL (Zero Local Cache)
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Seluruh aktivitas CRUD aplikasi langsung membaca dan menulis ke database PostgreSQL <strong>Supabase</strong> tanpa cache lokal atau browser. Script SQL sudah dilengkapi perlindungan Row Level Security (RLS) ketat sehingga data klien, booking, dan kas keuangan hanya bisa diakses melalui server menggunakan <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>.
                    </p>

                    {envDiagnostics && (
                      <div className="p-3 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
                        <span>
                          ENV <code className="font-mono text-slate-800">SUPABASE_URL</code>:{' '}
                          <strong className={envDiagnostics.hasSupabaseUrl ? 'text-[#389E0D]' : 'text-[#8C8C8C]'}>
                            {envDiagnostics.hasSupabaseUrl ? 'Terdeteksi' : 'Manual UI'}
                          </strong>
                        </span>
                        <span>
                          ENV <code className="font-mono text-slate-800">SUPABASE_SERVICE_ROLE_KEY</code>:{' '}
                          <strong className={envDiagnostics.hasSupabaseServiceRole ? 'text-[#389E0D]' : 'text-[#D48806]'}>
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
                          <label className="block font-semibold text-[#595959] mb-1">
                            Supabase Project URL
                          </label>
                          <input
                            type="text"
                            placeholder="https://xyzcompany.supabase.co"
                            value={supabaseUrl}
                            onChange={(e) => setSupabaseUrl(e.target.value)}
                            className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono text-xs focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-[#595959] mb-1">
                            Supabase Anon Public Key
                          </label>
                          <input
                            type="password"
                            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                            value={supabaseAnonKey}
                            onChange={(e) => setSupabaseAnonKey(e.target.value)}
                            className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono text-xs focus:outline-none"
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
                          className="rounded border-[#D9D9D9] text-[#262626] focus:ring-[#1677FF]/25"
                        />
                        <span className="text-xs font-medium text-[#595959]">
                          Aktifkan sinkronisasi otomatis ke Supabase setiap ada perubahan data
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={supabaseBusy}
                          onClick={() => handleSaveSupabase(supabaseSyncEnabled)}
                          className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                        >
                          Simpan Konfigurasi
                        </button>
                        <button
                          type="button"
                          disabled={supabaseBusy}
                          onClick={handleTestSupabase}
                          className="px-4 py-2 bg-[#F5F5F5] hover:bg-[#E6EBF1] disabled:opacity-60 text-slate-800 rounded-lg font-medium transition-colors"
                        >
                          Uji Koneksi &amp; Cek Tabel Supabase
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
                          className="px-4 py-2 bg-white hover:bg-[#FAFAFA] disabled:opacity-60 text-slate-800 border border-[#D9D9D9] rounded-lg font-medium transition-colors"
                        >
                          Tarik Data dari Supabase
                        </button>
                        <button
                          type="button"
                          onClick={handleCopySql}
                          className="px-4 py-2 bg-[#F6FFED] hover:bg-[#D9F7BE] text-[#389E0D] border border-[#B7EB8F] rounded-lg font-medium transition-colors flex items-center gap-1.5"
                        >
                          {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedSql ? 'Tersalin ke Clipboard!' : 'Salin Script SQL Schema'}</span>
                        </button>
                      </div>

                      {supabaseStatus && (
                        <p className="text-[11px] text-[#595959] font-medium p-2.5 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg">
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
                                  ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                                  : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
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
                  <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight">
                        <Cloud className="w-4 h-4 text-[#D48806]" />
                        <span>Penyimpanan Media Cloudflare R2</span>
                      </div>
                      <span
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-md border ${
                          envDiagnostics?.hasR2Binding ||
                          (envDiagnostics?.hasR2AccessKeyId && envDiagnostics?.hasR2SecretAccessKey)
                            ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                            : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
                        }`}
                      >
                        {envDiagnostics?.hasR2Binding
                          ? 'R2 Binding Cloudflare Aktif'
                          : envDiagnostics?.hasR2AccessKeyId && envDiagnostics?.hasR2SecretAccessKey
                          ? 'Kredensial R2 S3 Siap'
                          : 'R2 Wajib Dikonfigurasi'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Seluruh unggahan media (logo brand, foto paket layanan, portofolio, moodboard, referensi look, dan bukti pembayaran) langsung disimpan permanen ke <strong>Cloudflare R2 Object Storage</strong> tanpa fallback disk lokal atau base64 browser.
                    </p>

                    <div className="p-3 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg text-[11px] text-slate-600 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          BINDING <code className="font-mono text-slate-800">R2_BUCKET</code>:{' '}
                          <strong className={envDiagnostics?.hasR2Binding ? 'text-[#389E0D]' : 'text-[#8C8C8C]'}>
                            {envDiagnostics?.hasR2Binding ? 'Aktif (Cloudflare Pages)' : 'Mode S3 API'}
                          </strong>
                        </span>
                        <span>
                          ENV <code className="font-mono text-slate-800">R2_ACCESS_KEY_ID</code>:{' '}
                          <strong className={envDiagnostics?.hasR2AccessKeyId ? 'text-[#389E0D]' : 'text-[#D48806]'}>
                            {envDiagnostics?.hasR2AccessKeyId ? 'Terdeteksi di Server' : 'Belum diset di Secrets'}
                          </strong>
                        </span>
                        <span>
                          ENV <code className="font-mono text-slate-800">R2_SECRET_ACCESS_KEY</code>:{' '}
                          <strong className={envDiagnostics?.hasR2SecretAccessKey ? 'text-[#389E0D]' : 'text-[#D48806]'}>
                            {envDiagnostics?.hasR2SecretAccessKey ? 'Terdeteksi di Server' : 'Belum diset di Secrets'}
                          </strong>
                        </span>
                      </div>
                      <p className="text-[#8C8C8C]">
                        Demi keamanan, Access Key ID &amp; Secret Access Key R2 disimpan hanya pada variabel lingkungan server (<code className="font-mono">.env</code> / Secrets) atau R2 Binding di Cloudflare Pages. Unggahan akan ditolak jika penyimpanan R2 belum aktif.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block font-semibold text-[#595959] mb-1">
                          R2 Bucket Name
                        </label>
                        <input
                          type="text"
                          placeholder="aura-atelier-media"
                          value={r2Bucket}
                          onChange={(e) => setR2Bucket(e.target.value)}
                          className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono text-xs focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#595959] mb-1">
                          Cloudflare Account ID
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 7vpp2o52nge7h6bneh4twe"
                          value={r2AccountId}
                          onChange={(e) => setR2AccountId(e.target.value)}
                          className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono text-xs focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#595959] mb-1">
                          R2 Public Domain / r2.dev URL
                        </label>
                        <input
                          type="text"
                          placeholder="https://pub-xxxx.r2.dev"
                          value={r2PublicDomain}
                          onChange={(e) => setR2PublicDomain(e.target.value)}
                          className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono text-xs focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={r2Busy}
                        onClick={handleSaveR2}
                        className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                      >
                        Simpan Pengaturan R2
                      </button>
                      <button
                        type="button"
                        disabled={r2Busy}
                        onClick={handleTestR2}
                        className="px-4 py-2 bg-[#F5F5F5] hover:bg-[#E6EBF1] disabled:opacity-60 text-slate-800 rounded-lg font-medium transition-colors"
                      >
                        Uji Koneksi Bucket R2
                      </button>
                      <label className="px-4 py-2 bg-[#FFFBE6] hover:bg-[#FFF1B8] text-[#AD6800] border border-[#FFE58F] rounded-lg font-medium cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Uji Upload ke R2</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setR2Busy(true);
                            setR2Status('Mengunggah file uji coba langsung ke Cloudflare R2...');
                            try {
                              const uploaded = await uploadMediaAsset(file, {
                                folder: 'misc',
                                authToken,
                              });
                              setR2Status(
                                `Berhasil upload langsung ke Cloudflare R2: ${uploaded.url}`
                              );
                            } catch (err: unknown) {
                              setR2Status(
                                err instanceof Error ? err.message : 'Gagal upload gambar ke Cloudflare R2.'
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
                      <p className="text-[11px] text-[#595959] font-medium p-2.5 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg break-all">
                        Status: {r2Status}
                      </p>
                    )}
                  </div>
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

              {/* CLIENT PORTAL: PILIH LAYANAN (BOOKING) */}
              {effectiveTab === 'client-services' && isClientRole && (
                <div className="max-w-6xl">
                  <ServiceCheckoutCatalogPanel
                    packages={packages}
                    categories={serviceCategories}
                    eventTypes={eventTypes}
                    promotions={promotions}
                    defaultDpPercentage={profile.dpPercentage || 30}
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
              {effectiveTab === 'client-bookings' && isClientRole && (() => {
                const cbQ = clientBookingSearch.trim().toLowerCase();
                const filteredClientBookings = clientPersonalBookings.filter((b) => {
                  if (clientBookingStatusFilter !== 'all' && b.status !== clientBookingStatusFilter) return false;
                  if (!matchesDateRange(b.eventDate, tableDateFrom, tableDateTo)) return false;
                  if (cbQ) {
                    const matchService = b.serviceName.toLowerCase().includes(cbQ);
                    const matchCode = b.bookingCode.toLowerCase().includes(cbQ);
                    const matchLoc = (b.eventLocation || '').toLowerCase().includes(cbQ);
                    if (!matchService && !matchCode && !matchLoc) return false;
                  }
                  return true;
                });
                const pagedClientBookings = paginateList(filteredClientBookings, tablePageSize, tablePage);
                const hasCbFilters = Boolean(
                  tableDateFrom || tableDateTo || clientBookingSearch.trim() || clientBookingStatusFilter !== 'all'
                );

                return (
                <div className="max-w-5xl space-y-4">
                  <AdminFilterToolbar
                    showDateRange
                    dateLabel="Rentang Tgl Acara"
                    dateFrom={tableDateFrom}
                    dateTo={tableDateTo}
                    onDateFromChange={(v) => {
                      setTableDateFrom(v);
                      setTablePage(1);
                    }}
                    onDateToChange={(v) => {
                      setTableDateTo(v);
                      setTablePage(1);
                    }}
                    searchValue={clientBookingSearch}
                    onSearchChange={(v) => {
                      setClientBookingSearch(v);
                      setTablePage(1);
                    }}
                    searchPlaceholder="Cari kode booking, layanan, atau lokasi..."
                    filters={
                      <select
                        value={clientBookingStatusFilter}
                        onChange={(e) => {
                          setClientBookingStatusFilter(e.target.value);
                          setTablePage(1);
                        }}
                        className={ADMIN_SELECT_CLS}
                        aria-label="Filter Status Pesanan"
                      >
                        <option value="all">Semua Status</option>
                        <option value="pending">Menunggu DP</option>
                        <option value="confirmed">Dikonfirmasi</option>
                        <option value="completed">Selesai</option>
                        <option value="cancelled">Dibatalkan</option>
                      </select>
                    }
                    pageSize={tablePageSize}
                    onPageSizeChange={(size) => {
                      setTablePageSize(size);
                      setTablePage(1);
                    }}
                    hasActiveFilters={hasCbFilters}
                    onReset={() => {
                      setTableDateFrom('');
                      setTableDateTo('');
                      setClientBookingSearch('');
                      setClientBookingStatusFilter('all');
                      setTablePage(1);
                    }}
                    actions={
                      <button
                        type="button"
                        onClick={() => setActiveTab('client-services')}
                        className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 shadow-xs transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Buat Booking Baru</span>
                      </button>
                    }
                  />

                  <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
                    <div className="divide-y divide-[#F0F0F0] text-xs">
                      {pagedClientBookings.pagedItems.map((b) => (
                        <div
                          key={b.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#262626]">{b.serviceName}</span>
                              <span className="font-mono text-[11px] text-[#8C8C8C]">
                                #{b.bookingCode}
                              </span>
                            </div>
                            <p className="text-slate-600 mt-1">
                              {formatIndonesianDate(b.eventDate)} · Pukul {b.eventTime} {getTenantTimezoneAbbr(profile)} · {b.eventLocation}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {onOpenOrderTracking &&
                              b.status !== 'cancelled' &&
                              b.paymentStatus !== 'paid_in_full' && (
                                <button
                                  type="button"
                                  onClick={() => onOpenOrderTracking(b)}
                                  className="px-2.5 py-1 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium flex items-center gap-1 transition-colors"
                                  title="Bayar DP atau unggah bukti transfer"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>Bayar / Upload Bukti</span>
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => setSelectedInvoiceBooking(b)}
                              className="px-2.5 py-1 bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors"
                              title="Lihat & cetak kwitansi resmi"
                            >
                              <FileText className="w-3.5 h-3.5 text-slate-600" />
                              <span>Kwitansi</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedRundownBooking(b)}
                              className="px-2.5 py-1 bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors"
                              title="Lihat alur waktu rias Hari-H"
                            >
                              <Clock className="w-3.5 h-3.5 text-slate-600" />
                              <span>Rundown</span>
                            </button>
                            <span className="financial-amount font-semibold text-[#262626]">
                              {formatRupiah(b.totalPrice)}
                            </span>
                            <span
                              className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                                b.status === 'confirmed'
                                  ? 'bg-[#F6FFED] text-[#389E0D]'
                                  : b.status === 'pending'
                                  ? 'bg-[#FFFBE6] text-[#D48806]'
                                  : b.status === 'completed'
                                  ? 'bg-[#E6F4FF] text-[#1677FF]'
                                  : 'bg-[#FFF1F0] text-[#CF1322]'
                              }`}
                            >
                              {b.status === 'confirmed'
                                ? 'Dikonfirmasi'
                                : b.status === 'pending'
                                ? 'Menunggu DP'
                                : b.status === 'completed'
                                ? 'Selesai'
                                : 'Dibatalkan'}
                            </span>
                          </div>
                        </div>
                      ))}
                      {filteredClientBookings.length === 0 && (
                        <div className="p-8 text-center text-[#8C8C8C]">
                          {hasCbFilters
                            ? 'Tidak ada pesanan yang cocok dengan filter.'
                            : 'Belum ada pesanan yang terhubung dengan akun Anda. Gunakan email yang sama saat melakukan pemesanan.'}
                        </div>
                      )}
                    </div>
                    <AdminPaginationFooter
                      totalItems={filteredClientBookings.length}
                      startIdx={pagedClientBookings.startIdx}
                      endIdx={pagedClientBookings.endIdx}
                      currentPage={pagedClientBookings.currentPage}
                      totalPages={pagedClientBookings.totalPages}
                      onPageChange={setTablePage}
                    />
                  </div>
                </div>
                );
              })()}

              {/* CLIENT PORTAL: ULASAN SAYA */}
              {effectiveTab === 'client-reviews' && isClientRole && (
                <div className="max-w-4xl space-y-4">
                  {onSubmitReview && (
                    <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
                      <h3 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                        Bagikan Pengalaman Rias Anda
                      </h3>
                      {clientReviewNotice && (
                        <div className="p-3 rounded-lg bg-[#F6FFED] border border-[#B7EB8F] text-xs text-[#389E0D]">
                          {clientReviewNotice}
                        </div>
                      )}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!clientReviewComment.trim()) return;
                          const matchedBooking = clientPersonalBookings[0];
                          const res = await onSubmitReview({
                            clientName: currentUser.name,
                            eventType: clientReviewEvent,
                            rating: clientReviewRating,
                            comment: clientReviewComment.trim(),
                            eventDate: new Date().toISOString().split('T')[0],
                            verifiedBookingCode:
                              matchedBooking?.soCode || matchedBooking?.bookingCode || undefined,
                          });
                          if (res === false) {
                            setClientReviewNotice(
                              'Gagal mengirim ulasan. Periksa koneksi Anda dan coba lagi.'
                            );
                            return;
                          }
                          setClientReviewComment('');
                          setClientReviewNotice(
                            res === 'moderated'
                              ? 'Terima kasih! Ulasan Anda berhasil dikirim dan menunggu moderasi admin.'
                              : 'Terima kasih! Ulasan terverifikasi Anda berhasil dikirim dan ditampilkan.'
                          );
                          setTimeout(() => setClientReviewNotice(''), 5000);
                        }}
                        className="space-y-3 text-xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold text-[#595959] mb-1">
                              Jenis Acara
                            </label>
                            <select
                              value={clientReviewEvent}
                              onChange={(e) => setClientReviewEvent(e.target.value)}
                              className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg bg-white text-[#262626]"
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
                            <label className="block font-semibold text-[#595959] mb-1">
                              Penilaian (1 - 5 Bintang)
                            </label>
                            <select
                              value={clientReviewRating}
                              onChange={(e) => setClientReviewRating(Number(e.target.value))}
                              className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg bg-white text-[#262626]"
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
                          <label className="block font-semibold text-[#595959] mb-1">
                            Cerita &amp; Testimoni Anda *
                          </label>
                          <textarea
                            rows={3}
                            required
                            placeholder="Ceritakan hasil riasan, ketahanan makeup, dan pelayanan tim kami..."
                            value={clientReviewComment}
                            onChange={(e) => setClientReviewComment(e.target.value)}
                            className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                          ></textarea>
                        </div>
                        <button
                          type="submit"
                          className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium"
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
                          className="bg-white p-4 rounded-xl border border-[#E6EBF1] shadow-xs space-y-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#262626]">{rev.clientName}</span>
                            <span className="text-[#FAAD14]">{'★'.repeat(rev.rating)}</span>
                            <span className="text-[#8C8C8C]">({rev.eventType})</span>
                          </div>
                          <p className="text-[#595959] italic">"{rev.comment}"</p>
                          {rev.adminReply && (
                            <p className="text-[11px] text-[#8C8C8C] pt-1">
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
        <div className="fixed inset-0 z-60 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-2xl w-full shadow-2xl border border-[#E6EBF1] overflow-hidden my-auto max-h-[90vh] flex flex-col text-xs">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-[#1677FF] block">
                  Kirim Pesan Template Otomatis · 1-Klik
                </span>
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626] leading-snug truncate">
                  Kirim Pesan ke {reminderModalBooking.clientName}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setReminderModalBooking(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal pesan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 space-y-4">

            {/* Selector: All 12 Message Templates */}
            <div className="space-y-2.5">
              <label className="block font-semibold text-[#595959]">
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
                        ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-2xs'
                        : 'bg-[#FAFAFA] text-[#595959] border-[#E6EBF1] hover:bg-[#F5F5F5]'
                    }`}
                  >
                    <span className="block text-[11px] truncate">{tplDef.shortLabel}</span>
                    <span
                      className={`block text-[9px] truncate mt-0.5 ${
                        selectedReminderType === tplDef.key ? 'text-[#BFBFBF]' : 'text-[#8C8C8C]'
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
              <label className="block font-semibold text-[#595959] mb-1">
                Pratinjau Pesan yang Akan Dikirim:
              </label>
              <div className="p-3.5 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl max-h-56 overflow-y-auto text-[#595959] font-mono text-[11px] whitespace-pre-wrap leading-relaxed">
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
              <div className="p-3 bg-[#E6F4FF] border border-[#91CAFF] rounded-lg text-[#0958D9] text-[11px] font-medium">
                {reminderDispatchStatus}
              </div>
            )}
            </div>

            {/* Actions */}
            <div className="px-6 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0] grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDispatchReminder(true)}
                disabled={isSendingFonnte}
                className="w-full py-2 px-4 bg-[#1677FF] hover:bg-[#0958D9] disabled:bg-[#D9D9D9] text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {isSendingFonnte
                    ? 'Mengirim Pesan...'
                    : 'Kirim Otomatis via WhatsApp'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleDispatchReminder(false)}
                className="w-full py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-1.5"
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
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-[#E6EBF1] text-xs overflow-hidden my-auto">
            <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-[#F0F0F0] shrink-0">
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                {editingPkg ? 'Edit Paket Layanan' : 'Tambah Paket Baru'}
              </h4>
              <button
                type="button"
                onClick={() => setPackageModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal paket"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePackage} className="p-6 space-y-4 overflow-y-auto">
              {/* Foto Paket / Layanan */}
              <div className="space-y-2">
                <label className="block font-semibold text-[#595959]">Foto Paket / Layanan</label>
                <div className="flex flex-col sm:flex-row gap-3 items-start">
                  <div className="w-full sm:w-36 aspect-16/9 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] overflow-hidden flex items-center justify-center shrink-0">
                    {pkgImage ? (
                      <img
                        src={pkgImage}
                        alt={pkgName || 'Preview foto paket'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-[#8C8C8C]">
                        <ImageIcon className="w-5 h-5 text-[#BFBFBF]" />
                        <span className="text-[10px]">Belum ada foto</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 w-full space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="px-3 py-1.5 bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg text-[11px] font-medium cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Foto</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setPkgUploadError('');
                            try {
                              const uploaded = await uploadMediaAsset(file, {
                                folder: 'packages',
                                authToken,
                              });
                              setPkgImage(uploaded.url);
                            } catch (err: unknown) {
                              setPkgUploadError(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal mengunggah foto paket. Silakan coba lagi.'
                              );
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
                          className="px-2.5 py-1.5 text-[11px] text-[#CF1322] hover:bg-[#FFF1F0] rounded-lg font-medium transition-colors"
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
                      className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded-lg text-[11px] text-slate-800"
                    />
                    {pkgUploadError && (
                      <p className="text-[11px] text-[#CF1322] bg-[#FFF1F0] border border-[#FFA39E] rounded-lg px-2.5 py-1.5">
                        {pkgUploadError}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Nama Paket *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Akad & Resepsi Signature"
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Kategori Layanan</label>
                  <select
                    value={pkgDivision}
                    onChange={(e) => setPkgDivision(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] bg-white"
                  >
                    {serviceCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Jenis Acara</label>
                  <select
                    value={pkgCategory}
                    onChange={(e) => setPkgCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] bg-white"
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
                  <label className="block font-semibold text-[#595959] mb-1">Harga (IDR) *</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#8C8C8C]">
                      Rp
                    </span>
                    <RupiahInput
                      required
                      placeholder="Contoh: 175.000"
                      value={pkgPrice}
                      onValueChange={setPkgPrice}
                      className="w-full pl-9 pr-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums placeholder:text-[#BFBFBF]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Durasi (Jam)</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    placeholder="Kosongkan jika fleksibel"
                    value={pkgDuration}
                    onChange={(e) =>
                      setPkgDuration(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums placeholder:text-[#BFBFBF]"
                  />
                </div>
              </div>

              {(() => {
                const defaultDpPct = profile.dpPercentage || 30;
                const numericPkgPrice = Math.max(0, Number(pkgPrice) || 0);
                const defaultDpNominal =
                  numericPkgPrice > 0 ? Math.round((numericPkgPrice * defaultDpPct) / 100) : 0;
                const parsedPct = Number(pkgDpPercent);
                const calculatedPctNominal =
                  numericPkgPrice > 0 && Number.isFinite(parsedPct) && parsedPct > 0
                    ? Math.min(
                        numericPkgPrice,
                        Math.round((numericPkgPrice * Math.min(100, parsedPct)) / 100)
                      )
                    : 0;
                const numericNominalDp =
                  pkgDownPaymentMin === '' ? 0 : Math.max(0, Math.round(Number(pkgDownPaymentMin) || 0));

                return (
                  <div className="p-3 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-semibold text-[#595959]">Kebijakan Minimal DP</label>
                      <div
                        className="inline-flex rounded-lg border border-[#E6EBF1] bg-white p-0.5 text-[11px]"
                        role="group"
                        aria-label="Mode Minimal DP"
                      >
                        <button
                          type="button"
                          onClick={() => setPkgDpMode('default')}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                            pkgDpMode === 'default'
                              ? 'bg-[#1677FF] text-white'
                              : 'text-[#595959] hover:text-[#262626]'
                          }`}
                        >
                          Default ({defaultDpPct}%)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              pkgDpMode === 'nominal' &&
                              numericNominalDp > 0 &&
                              numericPkgPrice > 0
                            ) {
                              setPkgDpPercent(
                                Math.min(
                                  100,
                                  Math.max(1, Math.round((numericNominalDp / numericPkgPrice) * 100))
                                )
                              );
                            } else if (pkgDpPercent === '' || Number(pkgDpPercent) <= 0) {
                              setPkgDpPercent(10);
                            }
                            setPkgDpMode('percent');
                          }}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                            pkgDpMode === 'percent'
                              ? 'bg-[#1677FF] text-white'
                              : 'text-[#595959] hover:text-[#262626]'
                          }`}
                        >
                          Persen (%)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (pkgDpMode === 'percent' && calculatedPctNominal > 0) {
                              setPkgDownPaymentMin(calculatedPctNominal);
                            }
                            setPkgDpMode('nominal');
                          }}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                            pkgDpMode === 'nominal'
                              ? 'bg-[#1677FF] text-white'
                              : 'text-[#595959] hover:text-[#262626]'
                          }`}
                        >
                          Nominal (Rp)
                        </button>
                      </div>
                    </div>

                    {pkgDpMode === 'default' && (
                      <p className="text-[11px] text-[#595959] bg-white border border-[#E6EBF1] rounded-md px-3 py-2">
                        Mengikuti persentase DP default bisnis ({defaultDpPct}%).
                        {numericPkgPrice > 0 && (
                          <span className="font-semibold text-[#262626] ml-1 tabular-nums">
                            Estimasi DP: {formatRupiah(defaultDpNominal)}
                          </span>
                        )}
                      </p>
                    )}

                    {pkgDpMode === 'percent' && (
                      <div className="space-y-1.5">
                        <div className="relative">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            step="any"
                            placeholder="Contoh: 10"
                            value={pkgDpPercent}
                            onChange={(e) =>
                              setPkgDpPercent(
                                e.target.value === ''
                                  ? ''
                                  : Math.min(100, Math.max(0, Number(e.target.value)))
                              )
                            }
                            className="w-full pl-3 pr-9 py-2 bg-white border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums placeholder:text-[#BFBFBF]"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#8C8C8C]">
                            %
                          </span>
                        </div>
                        <p className="text-[10px] text-[#8C8C8C] tabular-nums">
                          {numericPkgPrice > 0 && Number(pkgDpPercent) > 0
                            ? `DP akan tersimpan sebesar ${formatRupiah(calculatedPctNominal)} (${pkgDpPercent}% dari ${formatRupiah(numericPkgPrice)}).`
                            : 'Masukkan persentase DP (1–100%) dan pastikan harga paket sudah diisi.'}
                        </p>
                      </div>
                    )}

                    {pkgDpMode === 'nominal' && (
                      <div className="space-y-1.5">
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#8C8C8C]">
                            Rp
                          </span>
                          <RupiahInput
                            placeholder="Contoh: 10.000"
                            value={pkgDownPaymentMin}
                            onValueChange={setPkgDownPaymentMin}
                            className="w-full pl-9 pr-3 py-2 bg-white border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums placeholder:text-[#BFBFBF]"
                          />
                        </div>
                        <p className="text-[10px] text-[#8C8C8C] tabular-nums">
                          {numericNominalDp > 0
                            ? numericPkgPrice > 0
                              ? numericNominalDp > numericPkgPrice
                                ? 'Melebihi harga paket; saat disimpan akan disesuaikan ke total harga.'
                                : `Setara ~${Math.round((numericNominalDp / numericPkgPrice) * 100)}% dari harga paket.`
                              : 'Nominal DP minimum khusus paket ini.'
                            : `Kosong atau 0 = mengikuti DP default bisnis (${defaultDpPct}%).`}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Deskripsi Singkat *
                </label>
                <textarea
                  required
                  rows={2}
                  value={pkgDescription}
                  onChange={(e) => setPkgDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                ></textarea>
              </div>

              {/* Fasilitas / Layanan Repeater */}
              <div className="space-y-2.5 pt-1">
                <div>
                  <label className="block font-semibold text-[#595959]">
                    Fasilitas / Layanan Termasuk ({pkgInclusions.length})
                  </label>
                  <span className="text-[11px] text-[#8C8C8C]">
                    Tambahkan item fasilitas satu per satu menggunakan tombol Tambah Fasilitas / Layanan di bawah.
                  </span>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {pkgInclusions.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 bg-[#FAFAFA] p-1.5 rounded-lg border border-[#E6EBF1]"
                    >
                      <span className="w-6 h-6 rounded-md bg-white border border-[#E6EBF1] text-[10px] font-semibold text-[#8C8C8C] flex items-center justify-center shrink-0 tabular-nums">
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
                        className="flex-1 px-2.5 py-1.5 bg-white border border-[#E6EBF1] rounded-md text-[#262626] focus:outline-none focus:border-[#1677FF]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPkgInclusions((prev) => {
                            if (prev.length <= 1) return [''];
                            return prev.filter((_, rowIdx) => rowIdx !== idx);
                          });
                        }}
                        className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors shrink-0"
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
                  className="w-full py-2 border border-dashed border-[#D9D9D9] hover:border-[#91CAFF] hover:bg-[#FAFAFA] text-[#595959] rounded-lg font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Fasilitas / Layanan</span>
                </button>
              </div>

              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPackageModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1677FF] text-white rounded-lg hover:bg-[#0958D9] font-medium transition-colors"
                >
                  Simpan Paket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GALLERY ADD PHOTO MODAL */}
      {portfolioModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-md w-full shadow-2xl border border-[#E6EBF1] overflow-hidden my-auto max-h-[90vh] flex flex-col text-xs">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between shrink-0">
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                Tambah Foto Galeri
              </h4>
              <button
                type="button"
                onClick={() => setPortfolioModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal foto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePortfolio} className="p-6 overflow-y-auto space-y-4">
              <label className={`w-full py-6 px-4 border-2 border-dashed rounded-xl flex flex-col items-center justify-center gap-2 text-center transition-colors ${
                portUploading
                  ? 'border-[#91CAFF] bg-[#E6F4FF]/40 cursor-wait'
                  : 'border-[#D9D9D9] hover:border-[#1677FF] hover:bg-[#FAFAFA] cursor-pointer'
              }`}>
                <Upload className="w-6 h-6 text-[#1677FF]" />
                <span className="font-semibold text-[#262626]">
                  {portUploading ? portUploadProgress || 'Mengunggah foto...' : 'Pilih Foto (bisa lebih dari 1)'}
                </span>
                <span className="text-[11px] text-[#8C8C8C]">
                  Otomatis dikonversi ke WebP dan disimpan ke galeri
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={portUploading}
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length === 0) return;
                    setPortUploadError('');
                    setPortUploading(true);
                    const uploadedUrls: string[] = [];
                    try {
                      for (let i = 0; i < files.length; i++) {
                        setPortUploadProgress(`Mengunggah ${i + 1} / ${files.length}...`);
                        const uploaded = await uploadMediaAsset(files[i], {
                          folder: 'portfolio',
                          authToken,
                        });
                        uploadedUrls.push(uploaded.url);
                      }
                      setPortImages((prev) => Array.from(new Set([...prev, ...uploadedUrls])));
                    } catch (err: unknown) {
                      if (uploadedUrls.length > 0) {
                        setPortImages((prev) => Array.from(new Set([...prev, ...uploadedUrls])));
                      }
                      setPortUploadError(
                        err instanceof Error
                          ? err.message
                          : 'Gagal mengunggah foto. Silakan coba lagi.'
                      );
                    } finally {
                      setPortUploading(false);
                      setPortUploadProgress('');
                      e.target.value = '';
                    }
                  }}
                />
              </label>

              {(portImages.length > 0 || portImage.trim()) && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-[#595959]">
                    Pratinjau ({portImages.length + (portImage.trim() && !portImages.includes(portImage.trim()) ? 1 : 0)} foto)
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                    {portImages.map((url, idx) => (
                      <div key={`${url}-${idx}`} className="relative aspect-square rounded-lg overflow-hidden border border-[#E6EBF1] bg-[#F5F5F5]">
                        <img src={url} alt="Pratinjau foto" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setPortImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 hover:bg-[#CF1322] text-white flex items-center justify-center"
                          aria-label="Hapus pratinjau"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Atau tempel URL foto langsung
                </label>
                <input
                  type="url"
                  value={portImage}
                  onChange={(e) => setPortImage(e.target.value)}
                  placeholder="https://contoh.com/foto.webp"
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans text-[11px]"
                />
              </div>

              {portUploadError && (
                <p className="text-[11px] text-[#CF1322] bg-[#FFF1F0] border border-[#FFA39E] rounded-lg px-2.5 py-1.5">
                  {portUploadError}
                </p>
              )}

              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPortfolioModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={portUploading || (portImages.length === 0 && !portImage.trim())}
                  className="px-4 py-2 bg-[#1677FF] text-white rounded-lg hover:bg-[#0958D9] disabled:opacity-50 font-medium transition-colors"
                >
                  {portImages.length > 1
                    ? `Simpan ${portImages.length} Foto`
                    : 'Simpan Foto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GALLERY LIGHTBOX PREVIEW */}
      {previewPortfolioItem && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPortfolioItem(null)}
        >
          <div
            className="relative max-w-4xl w-full flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  const target = previewPortfolioItem;
                  const ok = await confirm({
                    title: 'Hapus Foto Galeri?',
                    description: 'Foto ini akan dihapus permanen dari galeri.',
                    confirmLabel: 'Ya, Hapus',
                    cancelLabel: 'Tidak',
                    variant: 'danger',
                  });
                  if (!ok) return;
                  if (target.image) {
                    void deleteR2MediaAsset(target.image, {
                      authToken,
                      r2PublicDomain: r2PublicDomain || settings.r2PublicDomain,
                    });
                  }
                  if (target.beforeImage) {
                    void deleteR2MediaAsset(target.beforeImage, {
                      authToken,
                      r2PublicDomain: r2PublicDomain || settings.r2PublicDomain,
                    });
                  }
                  setPreviewPortfolioItem(null);
                  onDeletePortfolio(target.id);
                }}
                className="h-9 px-3 rounded-lg bg-white/15 hover:bg-[#CF1322] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewPortfolioItem(null)}
                className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewPortfolioItem.image}
              alt={previewPortfolioItem.title || 'Foto Galeri'}
              className="max-h-[82vh] max-w-full w-auto object-contain rounded-xl shadow-2xl"
            />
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
        variant="admin"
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

      {/* SO & BL Detail Views are now rendered full-page inside their respective tabs */}

      {/* EDIT BOOKING MODAL */}
      {editingBookingData && (() => {
        const editCategoryOptions = getDynamicCategoryOptions(serviceCategories).filter(
          (o) => o.id !== 'all'
        );
        const hasEditCategories = editCategoryOptions.length > 0;
        const hasDecorActive = serviceCategories.some((c) => c.isActive && c.id === 'decor');
        const hasMakeupActive = serviceCategories.some((c) => c.isActive && c.id === 'makeup');
        return (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-xl max-w-lg w-full border border-[#E6EBF1] shadow-2xl overflow-hidden text-xs my-auto max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">Edit Data Formulir Penjualan</h4>
                <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                  {hasEditCategories
                    ? 'Sesuaikan kategori layanan dan kelengkapan data reservasi.'
                    : 'Sesuaikan kelengkapan data reservasi klien.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBookingData(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup form edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cat = resolveBookingCategory(editingBookingData);
                const extraCount = Math.max(0, editingBookingData.additionalMakeupCount ?? 0);
                const decorAmt = hasDecorActive && cat === 'makeup' ? 0 : Math.max(0, editingBookingData.decorPrice || 0);
                const makeupAmt = hasMakeupActive && cat === 'decor' ? 0 : Math.max(0, editingBookingData.makeupPrice || 0);
                const extraAmt = extraCount * EXTRA_MAKEUP_FEE_PER_PERSON;
                const recomputedTotal =
                  decorAmt + makeupAmt > 0
                    ? Math.max(0, decorAmt + makeupAmt + extraAmt - (editingBookingData.discount || 0))
                    : editingBookingData.totalPrice;

                const finalUpdated: Booking = {
                  ...editingBookingData,
                  bookingCategory: editingBookingData.bookingCategory || cat,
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
                if (selectedInvoiceDetail?.id === finalUpdated.id) {
                  setSelectedInvoiceDetail(finalUpdated);
                }
                setEditingBookingData(null);
              }}
              className="p-6 overflow-y-auto flex-1 space-y-3"
            >
              {hasEditCategories && (
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Kategori</label>
                  <div className={`grid gap-1.5 ${editCategoryOptions.length >= 3 ? 'grid-cols-3' : editCategoryOptions.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {editCategoryOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setEditingBookingData((prev) =>
                            prev ? { ...prev, bookingCategory: opt.id as BookingCategory } : null
                          )
                        }
                        className={`py-2 px-2 rounded-lg border font-medium ${
                          (editingBookingData.bookingCategory || resolveBookingCategory(editingBookingData)) === opt.id
                            ? 'bg-[#1677FF] text-white border-[#1677FF]'
                            : 'bg-white text-[#595959] border-[#E6EBF1] hover:bg-[#FAFAFA]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(hasDecorActive || editingBookingData.decorEventType || editingBookingData.decorWidthMeters) && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Jenis Acara Dekorasi</label>
                    <input
                      type="text"
                      value={editingBookingData.decorEventType || ''}
                      onChange={(e) =>
                        setEditingBookingData({ ...editingBookingData, decorEventType: e.target.value })
                      }
                      placeholder="Pernikahan / Lamaran / Syukuran"
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Lebar Area Dekorasi Pelaminan (Meter)</label>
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
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Nama Lengkap Calon Pengantin *</label>
                  <input
                    type="text"
                    required
                    value={editingBookingData.clientName}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, clientName: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Nama Calon Pasangan</label>
                  <input
                    type="text"
                    value={editingBookingData.partnerName || ''}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, partnerName: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Nama Orang Tua / Wali Pengantin</label>
                <input
                  type="text"
                  value={editingBookingData.parentsName || ''}
                  onChange={(e) =>
                    setEditingBookingData({ ...editingBookingData, parentsName: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Alamat Lengkap Lokasi Acara *</label>
                <input
                  type="text"
                  required
                  value={editingBookingData.eventLocation}
                  onChange={(e) =>
                    setEditingBookingData({ ...editingBookingData, eventLocation: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Hari &amp; Tanggal Acara</label>
                  <input
                    type="date"
                    required
                    value={editingBookingData.eventDate}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, eventDate: e.target.value })
                    }
                    className="w-full px-2.5 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Waktu Akad Nikah</label>
                  <input
                    type="time"
                    value={editingBookingData.akadTime || ''}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, akadTime: e.target.value })
                    }
                    className="w-full px-2.5 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Layanan Rias Tambahan</label>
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
                    className="w-full px-2.5 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Estimasi Tamu (Orang)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    inputMode="numeric"
                    placeholder="Contoh: 300"
                    value={editingBookingData.estimatedGuests ?? ''}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        estimatedGuests:
                          e.target.value.trim() !== '' && Number(e.target.value) > 0
                            ? Math.min(50000, Math.round(Number(e.target.value)))
                            : undefined,
                      })
                    }
                    className="w-full px-2.5 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Estimasi Jarak (km)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20000}
                    step="0.1"
                    inputMode="decimal"
                    placeholder="Contoh: 12.5"
                    value={editingBookingData.estimatedDistanceKm ?? ''}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        estimatedDistanceKm:
                          e.target.value.trim() !== '' && Number(e.target.value) >= 0
                            ? Math.round(Math.min(20000, Number(e.target.value)) * 10) / 10
                            : undefined,
                      })
                    }
                    className="w-full px-2.5 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Nomor Telepon / WhatsApp Aktif *</label>
                  <input
                    type="text"
                    required
                    value={editingBookingData.clientPhone}
                    onChange={(e) =>
                      setEditingBookingData({ ...editingBookingData, clientPhone: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Akun Media Sosial</label>
                  <input
                    type="text"
                    value={editingBookingData.socialMediaHandle || ''}
                    onChange={(e) =>
                      setEditingBookingData({
                        ...editingBookingData,
                        socialMediaHandle: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626]"
                  />
                </div>
              </div>

              {hasDecorActive || hasMakeupActive ? (
                <div className={`grid gap-2.5 ${hasDecorActive && hasMakeupActive ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {hasDecorActive && (
                    <div>
                      <label className="block font-semibold text-[#595959] mb-1">Biaya Layanan Dekorasi (IDR)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#8C8C8C]">
                          Rp
                        </span>
                        <RupiahInput
                          value={editingBookingData.decorPrice ?? 0}
                          onValueChange={(val) =>
                            setEditingBookingData({
                              ...editingBookingData,
                              decorPrice: val === '' ? 0 : val,
                            })
                          }
                          className="w-full pl-9 pr-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                  {hasMakeupActive && (
                    <div>
                      <label className="block font-semibold text-[#595959] mb-1">Biaya Paket Tata Rias (IDR)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#8C8C8C]">
                          Rp
                        </span>
                        <RupiahInput
                          value={editingBookingData.makeupPrice ?? 0}
                          onValueChange={(val) =>
                            setEditingBookingData({
                              ...editingBookingData,
                              makeupPrice: val === '' ? 0 : val,
                            })
                          }
                          className="w-full pl-9 pr-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Total Biaya Layanan (IDR)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#8C8C8C]">
                      Rp
                    </span>
                    <RupiahInput
                      value={editingBookingData.totalPrice ?? 0}
                      onValueChange={(val) =>
                        setEditingBookingData({
                          ...editingBookingData,
                          totalPrice: val === '' ? 0 : val,
                        })
                      }
                      className="w-full pl-9 pr-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBookingData(null)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* CREATE INVOICE FROM SO / BL MODAL */}
      {createInvoiceModalOpen && (() => {
        const eligibleBookings = sortBookingsNewestFirst(
          bookings.filter((b) => !b.inCode && b.status !== 'cancelled'),
          'bill'
        );
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-xl max-w-lg w-full border border-[#E6EBF1] shadow-2xl overflow-hidden text-xs my-auto max-h-[90vh] flex flex-col">
              <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3 shrink-0">
                <div>
                  <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                    Pembuatan Invoice dari SO / Booking List
                  </h4>
                  <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                    Pilih pesanan (SO atau BL) yang belum memiliki Invoice untuk menerbitkan Kode IN.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateInvoiceModalOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                  aria-label="Tutup modal pembuatan invoice"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-6 py-3 divide-y divide-[#F0F0F0] max-h-80 overflow-y-auto flex-1">
                {eligibleBookings.map((b) => (
                  <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-[#262626]">
                        {b.blCode || b.soCode || b.bookingCode}
                      </span>
                      <span className="mx-1.5 text-[#BFBFBF]">·</span>
                      <span className="font-mono text-[#8C8C8C]">{b.clientCode}</span>
                      <p className="font-semibold text-[#262626] mt-0.5">{b.clientName}</p>
                      <p className="text-[#8C8C8C]">
                        {b.serviceName} · {formatRupiah(b.totalPrice)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (b.blCode) {
                          handleConfirmBookingToInvoice(b);
                        } else {
                          handleConfirmSOToInvoice(b);
                        }
                        setCreateInvoiceModalOpen(false);
                      }}
                      className="px-3 py-1.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium whitespace-nowrap transition-colors"
                    >
                      Terbitkan IN
                    </button>
                  </div>
                ))}
                {eligibleBookings.length === 0 && (
                  <p className="py-6 text-center text-[#8C8C8C]">
                    Semua pesanan aktif sudah memiliki Invoice.
                  </p>
                )}
              </div>

              <div className="px-6 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0] flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setCreateInvoiceModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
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
        variant="admin"
        serviceCategories={serviceCategories}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
          <div className="relative max-w-lg w-full bg-white rounded-xl border border-[#E6EBF1] shadow-2xl overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between">
              <span className="font-sans text-base font-semibold tracking-tight text-[#262626]">Foto Bukti Transfer Klien</span>
              <button
                type="button"
                onClick={() => setViewingReceiptUrl(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup foto bukti transfer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6">
              <div className="max-h-[70vh] overflow-auto rounded-lg bg-[#F5F5F5] border border-[#E6EBF1] flex items-center justify-center p-2">
                <img
                  src={viewingReceiptUrl}
                  alt="Bukti Transfer Pembayaran"
                  className="max-h-[65vh] w-auto object-contain rounded"
                />
              </div>
            </div>
            <div className="px-6 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0] flex justify-end">
              <button
                type="button"
                onClick={() => setViewingReceiptUrl(null)}
                className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg text-xs font-medium transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {currentUser.role === 'Super Admin' && authToken && rowResetTarget && (
        <SuperAdminResetModal
          isOpen={Boolean(rowResetTarget)}
          onClose={() => setRowResetTarget(null)}
          authToken={authToken}
          tenantId={activeTenantIdState}
          tenantName={profile.atelierName || activeTenantIdState}
          tenantTimezone={profile}
          mode="selected"
          selection={{
            bookingIds: rowResetTarget.bookingIds,
            contextLabel: rowResetTarget.contextLabel,
            previewCodes: rowResetTarget.previewCodes,
          }}
          onSuccess={async () => {
            setSelectedSoIds([]);
            setSelectedBlIds([]);
            await store.hydrateFromServer(authToken, true);
          }}
        />
      )}
    </div>
  );
};
