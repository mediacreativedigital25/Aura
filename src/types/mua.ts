export type ServiceCategory = string;

export type ServiceDivision = string;

export interface ServiceCategoryItem {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export interface EventTypeItem {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export type BookingCategory = 'decor' | 'makeup' | 'both';

export interface ServicePackage {
  id: string;
  name: string;
  category: ServiceCategory;
  serviceDivision?: ServiceDivision;
  price: number;
  durationHours: number;
  downPaymentMin: number;
  description: string;
  inclusions: string[];
  isPopular?: boolean;
  image?: string;
  tagline?: string;
}

export interface PackageAddon {
  id: string;
  name: string;
  price: number;
  description?: string;
  division?: string;
  isActive?: boolean;
}

export interface CartItem {
  cartItemId?: string;
  packageId: string;
  name: string;
  category: ServiceCategory;
  serviceDivision?: ServiceDivision;
  price: number;
  quantity: number;
  image?: string;
  durationHours?: number;
  addons?: PackageAddon[];
}

export interface BookingCartItem {
  packageId: string;
  name: string;
  division: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  addons?: PackageAddon[];
}

export interface RecentOrderSummary {
  bookingCode: string;
  clientPhone: string;
  clientName: string;
  serviceName: string;
  totalPrice: number;
  createdAt: string;
}

export type BookingStatus = 'pending' | 'confirmed' | 'reminder_sent' | 'completed' | 'cancelled';

export type MessageTemplateKey =
  | 'order_created'
  | 'order_confirmed'
  | 'payment_received'
  | 'overdue_3'
  | 'overdue_7'
  | 'overdue_14'
  | 'overdue_30'
  | 'reminder_h7'
  | 'reminder_h3'
  | 'reminder_h1'
  | 'reminder_h0'
  | 'event_completed_review'
  | 'follow_up_dp'
  | 'order_auto_cancelled'
  | 'tenant_created_credential'
  | 'user_created_credential';

export interface MessageTemplateItem {
  enabled: boolean;
  content: string;
}

export type MessageTemplatesMap = Record<MessageTemplateKey, MessageTemplateItem>;

export interface ReminderLog {
  id: string;
  timestamp: string;
  type: MessageTemplateKey | 'H-3' | 'H-1' | 'H-0' | 'confirmation' | 'custom';
  channel: 'fonnte_api' | 'whatsapp_direct';
  recipientPhone: string;
  recipientName: string;
  status: 'delivered' | 'opened_link' | 'failed';
  snippet: string;
}

export interface RundownItem {
  id: string;
  time: string;
  activity: string;
  person: string;
}

export type PaymentStatus = 'unpaid' | 'dp_paid' | 'paid_in_full';

export type CancellationRefundPolicy = 'forfeit' | 'percent' | 'custom' | 'full';

export interface BookingCancellationRecord {
  status: 'pending' | 'approved' | 'rejected';
  reason: string;
  refundPolicy: CancellationRefundPolicy;
  refundPercent: number;
  refundAmount: number;
  refundAccountId?: string;
  refundAccountName?: string;
  refundMethod?: 'Transfer Bank' | 'Tunai' | 'QRIS';
  refundDate?: string;
  refundReceiptUrl?: string;
  refundReceiptCode?: string;
  refundExpenseId?: string;
  refundExpenseCode?: string;
  refundBankRef?: string;
  sendWhatsApp?: boolean;
  requestedBy: string;
  requestedByRole: UserRole;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
}

export interface Booking {
  id: string;
  bookingCode: string;
  clientCode?: string;
  soCode?: string;
  blCode?: string;
  inCode?: string;
  soConfirmedAt?: string;
  blConfirmedAt?: string;
  inCreatedAt?: string;
  bookingCategory?: BookingCategory;
  decorEventType?: string;
  decorWidthMeters?: number;
  decorColorTheme?: string;
  decorLoadingTime?: string;
  decorMoodboardUrl?: string;
  partnerName?: string;
  parentsName?: string;
  akadTime?: string;
  readyTime?: string;
  hairOrHijabStyle?: string;
  skinNotes?: string;
  lookReferenceUrl?: string;
  additionalMakeupCount?: number;
  socialMediaHandle?: string;
  decorPackageId?: string;
  decorPackageName?: string;
  decorPrice?: number;
  makeupPrice?: number;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  serviceId: string;
  serviceName: string;
  eventDate: string; // YYYY-MM-DD
  eventTime: string; // HH:mm
  eventLocation: string;
  eventLocationMapsUrl?: string;
  eventLocationLatitude?: string;
  eventLocationLongitude?: string;
  estimatedDistanceKm?: number;
  guestCount: number;
  estimatedGuests?: number;
  notes?: string;
  subtotalPrice?: number;
  discount?: number;
  promoCode?: string;
  promoId?: string;
  totalPrice: number;
  dpPaid: number;
  paymentStatus?: PaymentStatus;
  paymentPlan?: 'dp' | 'full';
  paymentMethod?: 'transfer_bank' | 'virtual_account' | 'qris';
  termsAccepted?: boolean;
  selectedBankAccountId?: string;
  selectedBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentReceiptDate?: string;
  cartItems?: BookingCartItem[];
  rundown?: RundownItem[];
  assignedAssistant?: string;
  dressNotes?: string;
  status: BookingStatus;
  createdAt: string;
  reminderStatus: {
    confirmationSent?: boolean;
    h7Sent?: boolean;
    h3Sent?: boolean;
    h1Sent?: boolean;
    h0Sent?: boolean;
    lastSentAt?: string;
  };
  reminderLogs?: ReminderLog[];
  cancelledAt?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  refundPolicy?: CancellationRefundPolicy;
  refundPercent?: number;
  refundAmount?: number;
  refundAccountId?: string;
  refundAccountName?: string;
  refundMethod?: 'Transfer Bank' | 'Tunai' | 'QRIS';
  refundDate?: string;
  refundReceiptUrl?: string;
  refundReceiptCode?: string;
  refundExpenseId?: string;
  refundExpenseCode?: string;
  refundBankRef?: string;
  cancellationRequest?: BookingCancellationRecord;
}

export interface PortfolioItem {
  id: string;
  title: string;
  category: ServiceCategory;
  serviceDivision?: ServiceDivision;
  clientName: string;
  date: string;
  image: string;
  beforeImage?: string;
  makeupLook: string;
  complexionType: string;
  productsUsed: string[];
  description: string;
  isFeatured?: boolean;
}

export interface ClientReview {
  id: string;
  clientName: string;
  eventType: string;
  rating: number; // 1 - 5
  comment: string;
  eventDate: string;
  clientPhoto?: string;
  verifiedBookingCode?: string;
  isPublished: boolean;
  createdAt: string;
  adminReply?: string;
}

export interface ScheduleBlock {
  date: string; // YYYY-MM-DD
  reason: string;
  isFullDayBlocked: boolean;
}

export interface MUAProfile {
  atelierName: string;
  brandLogo?: string;
  artistName: string;
  tagline: string;
  bio: string;
  whatsappNumber: string; // 628xxxxxxxx (Public)
  ownerNotificationPhone?: string; // WhatsApp Owner untuk notifikasi pesanan masuk
  instagramHandle: string;
  province?: string;
  city: string; // Kabupaten/Kota
  district?: string; // Kecamatan
  village?: string; // Desa/Kelurahan
  studioAddress: string; // Detail jalan & nomor bangunan
  latitude?: string;
  longitude?: string;
  mapsUrl?: string;
  timezone?: 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';
  operationalHours: string;
  dpPercentage: number;
  portraitImage: string;
  heroImage: string;
  termsAndConditions: string[];
  skinPrepTips: {
    title: string;
    advice: string;
  }[];
}

export type DocumentTemplateKind = 'invoice' | 'financialReport';
export type DocumentPresetId = 'classic' | 'modern' | 'editorial' | 'compact';
export type DocumentPaperSize = 'a4' | 'a5' | 'thermal80';
export type DocumentFontFamily = 'sans' | 'serif' | 'dm' | 'mono';
export type DocumentHeaderLayout = 'split' | 'centered' | 'minimal';

export interface DocumentStyleTemplate {
  preset: DocumentPresetId;
  paperSize: DocumentPaperSize;
  accentColor: string;
  fontFamily: DocumentFontFamily;
  headerLayout: DocumentHeaderLayout;
  showLogo: boolean;
  customLogoUrl?: string;
  headerSubtitle?: string;
  headerNote?: string;
  showStamp: boolean;
  stampUrl?: string;
  stampLabel?: string;
  showSignature: boolean;
  signatureUrl?: string;
  signerName?: string;
  signerTitle?: string;
  footerNote?: string;
  showBankDetails: boolean;
  showTerms: boolean;
  showLineItemNotes: boolean;
}

export interface GlobalDocumentTemplatesConfig {
  invoice: DocumentStyleTemplate;
  financialReport: DocumentStyleTemplate;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TenantDocumentTemplatesOverride {
  useCustomInvoice?: boolean;
  invoice?: Partial<DocumentStyleTemplate>;
  useCustomFinancialReport?: boolean;
  financialReport?: Partial<DocumentStyleTemplate>;
  updatedAt?: string;
}

export interface IntegrationSettings {
  fonnteDevice: string;
  autoSendConfirmation: boolean;
  autoSendReminderH3: boolean;
  autoSendReminderH1: boolean;
  reminderH3Template: string;
  reminderH1Template: string;
  reminderH0Template: string;
  messageTemplates?: Partial<MessageTemplatesMap>;
  documentTemplatesOverride?: TenantDocumentTemplatesOverride;
  hasTenantFonnteToken?: boolean;
  tenantFonnteTokenMasked?: string;
  hasProviderFonnteToken?: boolean;
  fonnteTokenSource?: 'tenant' | 'provider' | 'none';
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseSyncEnabled: boolean;
  r2AccountId: string;
  r2BucketName: string;
  r2PublicDomain: string;
  changelogs?: ChangelogEntry[];
}

export interface HeroProofItem {
  title: string;
  desc: string;
}

export interface WhyChooseUsItem {
  id: string;
  title: string;
  desc: string;
}

export interface ServiceHighlightItem {
  id: string;
  title: string;
  subtitle: string;
  desc: string;
  tag: string;
}

export interface BlogPostItem {
  id: string;
  title: string;
  category: string;
  readTime: string;
  date: string;
  snippet: string;
  image: string;
  content: string[];
}

export interface FAQItem {
  id: string;
  q: string;
  a: string;
}

export type HomepageSectionKey =
  | 'hero'
  | 'portfolio'
  | 'whyChooseUs'
  | 'services'
  | 'reviews'
  | 'pricing'
  | 'blog'
  | 'faq'
  | 'footer';

export type SectionFontFamily =
  | 'default'
  | 'figtree'
  | 'helvetica'
  | 'lato'
  | 'worksans'
  | 'inter'
  | 'serif'
  | 'playfair'
  | 'cormorant'
  | 'lora'
  | 'jakarta'
  | 'dmsans'
  | 'outfit'
  | 'manrope'
  | 'mono';

export type SectionHeadingSize = 'sm' | 'md' | 'lg' | 'xl';
export type SectionBodySize = 'xs' | 'sm' | 'md' | 'lg';
export type SectionPaddingSize = 'compact' | 'normal' | 'spacious';
export type SectionTextAlign = 'left' | 'center' | 'right';

export interface SectionStyleConfig {
  headingFont?: SectionFontFamily;
  bodyFont?: SectionFontFamily;
  buttonFont?: SectionFontFamily;
  headingSize?: SectionHeadingSize;
  bodySize?: SectionBodySize;
  buttonSize?: SectionBodySize;
  backgroundColor?: string;
  headingColor?: string;
  textColor?: string;
  accentColor?: string;
  buttonBgColor?: string;
  buttonTextColor?: string;
  paddingY?: SectionPaddingSize;
  textAlign?: SectionTextAlign;
}

export interface SeoConfig {
  title?: string;
  description?: string;
  keywords?: string;
  ogImage?: string;
  faviconUrl?: string;
}

export interface PlatformSeoConfig {
  defaultOgImage?: string;
  defaultTitleSuffix?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface LiveSalesNotificationConfig {
  enabled: boolean;
  sourceFilter: 'confirmed_only' | 'all_active';
  nameFormat: 'first_name' | 'first_last_initial';
}

export interface PublicBookingProof {
  id: string;
  firstName: string;
  lastInitial?: string;
  packageId?: string;
  serviceName: string;
  createdAt: string;
  isVerified: boolean;
}

export interface HomepageConfig {
  showClientAuth?: boolean;
  liveSalesNotification?: LiveSalesNotificationConfig;
  seo?: SeoConfig;
  hero: {
    visible: boolean;
    kicker: string;
    headline: string;
    subtitle: string;
    primaryCtaText: string;
    secondaryCtaText: string;
    whatsappCtaText: string;
    showDateChecker: boolean;
    dateCheckerTitle: string;
    artistBadgeRole: string;
    artistRatingLabel: string;
    showProofBar: boolean;
    proofItems: HeroProofItem[];
    style?: SectionStyleConfig;
  };
  portfolio: {
    visible: boolean;
    kicker: string;
    title: string;
    subtitle: string;
    showBeforeAfterSlider: boolean;
    sliderKicker: string;
    sliderTitle?: string;
    sliderDesc: string;
    sliderBeforeImage?: string;
    sliderAfterImage?: string;
    style?: SectionStyleConfig;
  };
  whyChooseUs: {
    visible: boolean;
    kicker: string;
    title: string;
    subtitle: string;
    items: WhyChooseUsItem[];
    style?: SectionStyleConfig;
  };
  services: {
    visible: boolean;
    kicker: string;
    title: string;
    subtitle: string;
    items: ServiceHighlightItem[];
    style?: SectionStyleConfig;
  };
  reviews: {
    visible: boolean;
    kicker: string;
    title: string;
    subtitle: string;
    allowSubmitReview: boolean;
    style?: SectionStyleConfig;
  };
  pricing: {
    visible: boolean;
    kicker: string;
    title: string;
    subtitle: string;
    footnoteText: string;
    style?: SectionStyleConfig;
  };
  blog: {
    visible: boolean;
    kicker: string;
    title: string;
    subtitle: string;
    posts: BlogPostItem[];
    style?: SectionStyleConfig;
  };
  faq: {
    visible: boolean;
    kicker: string;
    title: string;
    subtitle: string;
    items: FAQItem[];
    showWhatsappCta: boolean;
    whatsappCtaTitle: string;
    whatsappCtaSubtitle: string;
    style?: SectionStyleConfig;
  };
  footer: {
    visible: boolean;
    showAdminLink?: boolean;
    description: string;
    ctaButtonText: string;
    bottomNote: string;
    copyrightText: string;
    style?: SectionStyleConfig;
  };
}

export type UserRole = 'Super Admin' | 'Owner' | 'Admin' | 'Client';

export type TenantStatus = 'active' | 'suspended';

export interface TenantRecord {
  id: string;
  tenantCode?: string;
  slug: string;
  name: string;
  domains: string[];
  primaryDomain?: string;
  status: TenantStatus;
  plan: string;
  ownerEmail?: string;
  notes?: string;
  subscriptionExpiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PlatformSubscription {
  tenantId: string;
  tenantName: string;
  slug: string;
  plan: string;
  status: TenantStatus;
  expiresAt: string;
  ownerEmail?: string;
  monthlyFee: number;
}

export type BillingCycle = 'monthly' | 'yearly';

export interface GlobalServiceItem {
  id: string;
  code?: string;
  name: string;
  category: string;
  division: string;
  billingCycle: BillingCycle;
  defaultPrice: number;
  minDuration?: number;
  monthlyPrice?: number;
  yearlyPrice?: number;
  yearlyMinDuration?: number;
  description: string;
  features?: string[];
  isPopular?: boolean;
  isActive: boolean;
}

export type SubscriptionOrderStatus =
  | 'pending_payment'
  | 'waiting_confirmation'
  | 'trial_active'
  | 'confirmed'
  | 'rejected';

export type SubscriptionPaymentStage = 'dp' | 'pelunasan' | 'full';

export interface SubscriptionPaymentRecord {
  id: string;
  stage: SubscriptionPaymentStage;
  amount: number;
  paymentMethod: 'transfer_bank' | 'qris' | 'virtual_account';
  paymentBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentNotes?: string;
  status: 'waiting_confirmation' | 'confirmed' | 'rejected';
  submittedAt: string;
  confirmedAt?: string;
  confirmedBy?: string;
  rejectionReason?: string;
}

export interface TenantSubscriptionOrder {
  id: string;
  invoiceCode: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  billingCycle: BillingCycle;
  unitPrice?: number;
  durationCount?: number;
  minDuration?: number;
  amount: number;
  paymentPlan?: 'dp' | 'full';
  dpPercentage?: number;
  dpAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  trialDays?: number;
  trialStartedAt?: string;
  trialEndsAt?: string;
  dpConfirmedAt?: string;
  paymentMethod: 'transfer_bank' | 'qris' | 'virtual_account';
  paymentBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentNotes?: string;
  submittedByEmail?: string;
  submittedByName?: string;
  status: SubscriptionOrderStatus;
  createdAt: string;
  paidSubmittedAt?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  rejectionReason?: string;
  activatedExpiresAt?: string;
  paymentHistory?: SubscriptionPaymentRecord[];
  contractData?: SubscriptionContractSignature;
}

export type ContractVerificationStatus = 'pending_verification' | 'verified' | 'rejected';

export interface SubscriptionContractSignature {
  contractNumber?: string;
  orderId?: string;
  ownerName: string;
  businessName: string;
  businessField: string;
  whatsappNumber?: string;
  agreementDate?: string;
  clientSignatureDataUrl?: string;
  clientSignedAt?: string;
  clientSignedByName?: string;
  providerSignatureDataUrl?: string;
  providerSignedAt?: string;
  providerSignedByName?: string;
  signatureHash?: string;
  verificationStatus?: ContractVerificationStatus;
  verifiedAt?: string;
  verifiedBy?: string;
  verificationNotes?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}

export interface SuperAdminContractListItem {
  key: string;
  sourceType: 'order' | 'tenant';
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  primaryDomain?: string;
  ownerEmail?: string;
  orderId?: string;
  invoiceCode?: string;
  serviceName?: string;
  billingCycle?: BillingCycle;
  durationCount?: number;
  amount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  orderStatus?: SubscriptionOrderStatus;
  createdAt?: string;
  contractNumber: string;
  verificationStatus: 'unsigned' | ContractVerificationStatus;
  contractData: SubscriptionContractSignature;
}

export interface PlatformBillingConfig {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  qrisImageUrl?: string;
  qrisNote?: string;
  whatsappContact?: string;
  dpPercentage?: number;
  trialDays?: number;
  providerName?: string;
  providerTagline?: string;
  providerSignatureDataUrl?: string;
}

export interface TenantSummary {
  id: string;
  tenantCode?: string;
  slug: string;
  name: string;
  primaryDomain?: string;
  status: TenantStatus;
  plan?: string;
}

export interface AuthUser {
  id: string;
  tenantId?: string;
  username: string;
  email: string;
  name: string;
  role: UserRole;
  avatar?: string;
  whatsapp?: string;
  createdAt?: string;
}

export interface CashBankAccount {
  id: string;
  name: string;
  type: 'cash' | 'bank' | 'qris';
  accountNumber?: string;
  accountHolder?: string;
  openingBalance: number;
  isActive: boolean;
  showInCheckout?: boolean;
  qrisImageUrl?: string;
}

export type PaymentVerificationStatus = 'pending' | 'verified' | 'rejected';

export interface PaymentTransaction {
  id: string;
  receiptCode: string;
  date: string; // YYYY-MM-DD
  bookingId?: string;
  clientCode?: string;
  clientName?: string;
  invoiceCode?: string;
  accountId: string;
  accountName: string;
  direction: 'in' | 'out';
  category: 'dp' | 'pelunasan' | 'lainnya' | 'operasional' | 'transfer' | 'refund';
  amount: number;
  method: 'Transfer Bank' | 'Tunai' | 'QRIS';
  notes?: string;
  createdAt: string;
  verificationStatus?: PaymentVerificationStatus;
  receiptUrl?: string;
  senderName?: string;
  submittedBy?: 'client' | 'admin';
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
}

export type PromotionType = 'coupon' | 'category' | 'product';
export type DiscountValueType = 'percentage' | 'fixed';

export interface Promotion {
  id: string;
  name: string;
  type: PromotionType; // 'coupon' | 'category' | 'product'
  code?: string; // Uppercase coupon code, e.g. 'WEDDING2026' (wajib untuk tipe coupon)
  discountType: DiscountValueType; // 'percentage' | 'fixed'
  discountValue: number; // e.g. 10 (%) atau 500000 (IDR)
  minSpend?: number; // Nilai pesanan minimal (IDR)
  maxDiscount?: number; // Maksimum potongan diskon (IDR) bila persentase
  targetCategory?: BookingCategory | 'all'; // 'decor' | 'makeup' | 'both' | 'all'
  targetPackageIds?: string[]; // Daftar ID paket layanan (bila tipe product)
  usageLimit?: number; // Batas kuota total pemakaian
  usageCount: number; // Jumlah yang telah digunakan
  validFrom: string; // YYYY-MM-DD
  validUntil: string; // YYYY-MM-DD
  isActive: boolean;
  description?: string;
  createdAt: string;
}

export type ChangelogCategory = 'fitur' | 'peningkatan' | 'perbaikan' | 'tampilan';
export type ChangelogItemType = 'added' | 'improved' | 'fixed';

export interface ChangelogChangeItem {
  type: ChangelogItemType;
  text: string;
}

export interface ChangelogEntry {
  id: string;
  version: string; // Format: V1.0.1, V1.0.2, ...
  releaseDate: string; // YYYY-MM-DD
  title: string;
  summary: string;
  category: ChangelogCategory;
  author?: string;
  items: ChangelogChangeItem[];
}

export interface ExpenseItem {
  id: string;
  expenseCode: string; // CE2026120001
  date: string; // YYYY-MM-DD
  expenseType: string; // Operasional Studio, Transportasi & Kurir, Pembelian Kosmetik/Bahan, Honor/Gaji Tim, Maintenance, Lainnya
  title: string;
  description?: string;
  amount: number;
  cashAccountId?: string;
  accountName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'paid' | 'deleted';
  receiptUrl?: string; // upload bukti pengeluaran
  submittedBy?: string;
  submittedByRole?: string;
  approvedBy?: string;
  approvedAt?: string;
  paidBy?: string;
  paidAt?: string;
  deletedBy?: string;
  deletedAt?: string;
  deletedReason?: string;
  bankReference?: string;
  refundMethod?: 'Transfer Bank' | 'Tunai' | 'QRIS';
  isCancellationRefund?: boolean;
  linkedBookingId?: string;
  linkedBookingCode?: string;
  refundTransactionId?: string;
  refundReceiptCode?: string;
  cashTransactionId?: string;
  reversalTransactionId?: string;
  reversalReceiptCode?: string;
  createdAt: string;
}

export interface TransactionResetAuditEntry {
  id: string;
  tenantId: string;
  tenantName: string;
  resetType: 'bulk' | 'selected';
  scopeLabel: string;
  reason: string;
  performedBy: string;
  performedByRole: string;
  label: string; // 'Reset by Super Admin'
  createdAt: string;
  counts: {
    bookings: number;
    paymentTransactions: number;
    expenses: number;
    reviews: number;
    scheduleBlocks: number;
    promoUsageReset: number;
    cashAccountsResetToZero: number;
  };
  removedCodes: {
    bookings: string[];
    payments: string[];
    expenses: string[];
  };
  balanceBefore: number;
  balanceAfter: number;
  resetOpeningBalances: boolean;
}

export interface TenantResetSummary {
  bookings: number;
  paymentTransactions: number;
  expenses: number;
  reviews: number;
  scheduleBlocks: number;
  promotionsWithUsage: number;
  cashAccounts: number;
  totalBalance: number;
  openingBalanceTotal: number;
}


