import React, { useState, useMemo, useEffect } from 'react';
import { getAuthToken, getAuthUser } from '../lib/authSession';
import {
  ServicePackage,
  Booking,
  BookingCategory,
  BookingCartItem,
  CartItem,
  CashBankAccount,
  MUAProfile,
  ScheduleBlock,
  Promotion,
  IntegrationSettings,
  ServiceCategoryItem,
  EventTypeItem,
} from '../types/mua';
import {
  formatRupiah,
  formatIndonesianDate,
  normalizeIndonesianPhone,
  generateBookingConfirmationMessage,
  sendFonnteMessage,
} from '../lib/fonnte';
import { getEffectiveTemplateForBooking } from '../lib/messageTemplates';
import { getTenantTimezoneAbbr } from '../lib/timezone';
import {
  EXTRA_MAKEUP_FEE_PER_PERSON,
  getCartItemUnitPrice,
  getPackageDivision,
} from '../lib/bookingCategories';
import { uploadPublicMediaAsset } from '../lib/imageUpload';
import { generateNextDocumentCode, resolveClientCode } from '../lib/documentCodes';
import { store, BookedSlotSummary, calculatePromoDiscount } from '../lib/store';
import { WilayahSelector } from './common/WilayahSelector';
import { calculateDistanceKm, formatDistanceKm } from '../lib/wilayah';
import {
  ArrowLeft,
  ArrowRight,
  Tag,
  ShieldCheck,
  Sparkles,
  Copy,
  Check,
  AlertCircle,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  Building2,
  Upload,
  ChevronDown,
  ChevronUp,
  MapPin,
  QrCode,
  CreditCard,
  X,
} from 'lucide-react';

interface CheckoutPageProps {
  packages: ServicePackage[];
  cartItems: CartItem[];
  profile: MUAProfile;
  schedule: ScheduleBlock[];
  bookings: Booking[];
  bookedSlots?: BookedSlotSummary[] | null;
  promotions: Promotion[];
  cashAccounts?: CashBankAccount[];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  settings?: IntegrationSettings;
  initialPackage?: ServicePackage | null;
  initialStep?: 1 | 2 | 3;
  initialEventDate?: string;
  onUpdateCartQuantity: (targetId: string, quantity: number) => void;
  onRemoveCartItem: (targetId: string) => void;
  onRemoveCartAddon?: (targetId: string, addonId: string) => void;
  onAddPackageToCart: (pkg: ServicePackage) => void;
  onClearCart: () => void;
  onNavigateHome: () => void;
  onBookingCreated: (booking: Booking) => void | boolean | Promise<boolean>;
  onOrderCompleted: (booking: Booking) => void;
}

const CHECKOUT_STEPS: Array<{ step: 1 | 2 | 3; numberLabel: string; title: string }> = [
  { step: 1, numberLabel: '01', title: 'Review Pesanan' },
  { step: 2, numberLabel: '02', title: 'Detail Acara' },
  { step: 3, numberLabel: '03', title: 'Pembayaran' },
];

const HIJAB_HAIRDO_OPTIONS = [
  'Hijab Styling Modern / Clean',
  'Hijab Adat / Siger / Sunda',
  'Hairdo Sanggul Modern',
  'Hairdo Loose Wave / Natural',
  'Hairdo Adat Tradisional',
  'Menyesuaikan Referensi Look',
];

const GENERAL_EVENT_PRESETS = [
  'Akad Nikah',
  'Resepsi Pernikahan',
  'Akad & Resepsi',
  'Lamaran / Tunangan',
  'Wisuda',
  'Photoshoot / Prewedding',
  'Pengajian / Syukuran',
];

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  packages,
  cartItems,
  profile,
  schedule,
  bookings,
  bookedSlots,
  promotions,
  cashAccounts,
  serviceCategories,
  eventTypes,
  settings,
  initialPackage,
  initialStep = 1,
  initialEventDate = '',
  onUpdateCartQuantity,
  onRemoveCartItem,
  onRemoveCartAddon,
  onAddPackageToCart,
  onClearCart,
  onNavigateHome,
  onBookingCreated,
  onOrderCompleted,
}) => {
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(() =>
    cartItems.length > 0 ? initialStep : 1
  );
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState<boolean>(false);

  useEffect(() => {
    if (cartItems.length > 0 && initialStep) {
      setCurrentStep(initialStep);
    }
  }, [initialStep]);

  const activeServiceCategories = useMemo(
    () =>
      (serviceCategories && serviceCategories.length > 0
        ? serviceCategories
        : store.getServiceCategories()
      ).filter((c) => c.isActive),
    [serviceCategories]
  );

  const activeEventTypes = useMemo(
    () =>
      (eventTypes && eventTypes.length > 0 ? eventTypes : store.getEventTypes()).filter(
        (e) => e.isActive
      ),
    [eventTypes]
  );

  const eventOptions = useMemo(() => {
    const names = new Set<string>(GENERAL_EVENT_PRESETS);
    activeEventTypes.forEach((ev) => {
      if (ev.name) names.add(ev.name);
    });
    return Array.from(names);
  }, [activeEventTypes]);

  const getDivisionDisplayName = (divSlug: string): string => {
    const matched = activeServiceCategories.find((c) => c.id === divSlug);
    if (matched) return matched.name;
    if (divSlug === 'decor') return 'Dekorasi';
    if (divSlug === 'makeup') return 'Tata Rias';
    return divSlug.charAt(0).toUpperCase() + divSlug.slice(1);
  };

  useEffect(() => {
    if (cartItems.length === 0 && initialPackage) {
      onAddPackageToCart(initialPackage);
    }
  }, [initialPackage]);

  // Quick-add package filter & selector in Step 1
  const [quickAddDivisionFilter, setQuickAddDivisionFilter] = useState<string>('all');
  const filteredQuickAddPackages = useMemo(() => {
    if (quickAddDivisionFilter === 'all') return packages;
    return packages.filter((p) => {
      const div = p.serviceDivision || getPackageDivision(p);
      return div === quickAddDivisionFilter;
    });
  }, [packages, quickAddDivisionFilter]);

  const [quickAddPkgId, setQuickAddPkgId] = useState<string>(() => packages[0]?.id || '');

  useEffect(() => {
    if (
      filteredQuickAddPackages.length > 0 &&
      !filteredQuickAddPackages.some((p) => p.id === quickAddPkgId)
    ) {
      setQuickAddPkgId(filteredQuickAddPackages[0].id);
    }
  }, [filteredQuickAddPackages, quickAddPkgId]);

  // Step 2 - Bagian 1 (Data Umum)
  const loggedClientUser = useMemo(() => {
    const u = getAuthUser();
    return u && u.role === 'Client' ? u : null;
  }, []);
  const todayStr = new Date().toISOString().split('T')[0];
  const [clientName, setClientName] = useState<string>(() => loggedClientUser?.name || '');
  const [partnerName, setPartnerName] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>(() => loggedClientUser?.whatsapp || '');
  const [clientEmail, setClientEmail] = useState<string>(() => loggedClientUser?.email || '');
  const [socialMediaHandle, setSocialMediaHandle] = useState<string>('');
  const [eventDate, setEventDate] = useState<string>(initialEventDate || '');
  const [decorEventPreset, setDecorEventPreset] = useState<string>(
    () => GENERAL_EVENT_PRESETS[0]
  );
  const [decorCustomEventType, setDecorCustomEventType] = useState<string>('');
  const [eventLocation, setEventLocation] = useState<string>('');
  const [eventLocationMapsUrl, setEventLocationMapsUrl] = useState<string>('');
  const [lastAutoRegionText, setLastAutoRegionText] = useState<string>('');
  const [selectedRegion, setSelectedRegion] = useState<{
    province?: string;
    city?: string;
    district?: string;
    village?: string;
    latitude?: string;
    longitude?: string;
    mapsUrl?: string;
  }>({});

  const estimatedDistanceKm = useMemo(
    () =>
      calculateDistanceKm(
        profile.latitude,
        profile.longitude,
        selectedRegion.latitude,
        selectedRegion.longitude
      ),
    [profile.latitude, profile.longitude, selectedRegion.latitude, selectedRegion.longitude]
  );

  useEffect(() => {
    if (initialEventDate && !eventDate) {
      setEventDate(initialEventDate);
    }
  }, [initialEventDate, eventDate]);

  // Step 2 - Bagian 2 (Detail Teknis Dinamis - MUA)
  const [eventTime, setEventTime] = useState<string>('05:30');
  const [readyTime, setReadyTime] = useState<string>('08:30');
  const [hairOrHijabStyle, setHairOrHijabStyle] = useState<string>(HIJAB_HAIRDO_OPTIONS[0]);
  const [additionalMakeupCount, setAdditionalMakeupCount] = useState<number>(0);
  const [skinNotes, setSkinNotes] = useState<string>('');
  const [lookReferenceUrl, setLookReferenceUrl] = useState<string>('');
  const [isUploadingLook, setIsUploadingLook] = useState<boolean>(false);

  // Step 2 - Bagian 2 (Detail Teknis Dinamis - Dekorasi)
  const [decorWidthMeters, setDecorWidthMeters] = useState<string>('6');
  const [decorColorTheme, setDecorColorTheme] = useState<string>('');
  const tzLabel = getTenantTimezoneAbbr(profile);
  const [decorLoadingTime, setDecorLoadingTime] = useState<string>(`H-1 Malam (21:00 ${tzLabel})`);
  const [decorMoodboardUrl, setDecorMoodboardUrl] = useState<string>('');
  const [isUploadingMoodboard, setIsUploadingMoodboard] = useState<boolean>(false);

  const [estimatedGuests, setEstimatedGuests] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const isDateBlocked = useMemo(() => {
    if (!eventDate) return null;
    const foundBlock = schedule.find((s) => s.date === eventDate && s.isFullDayBlocked);
    if (foundBlock) return foundBlock;

    const activeSlots = Array.isArray(bookedSlots)
      ? bookedSlots.filter((b) => b.eventDate === eventDate && b.status !== 'cancelled')
      : bookings.filter((b) => b.eventDate === eventDate && b.status !== 'cancelled');

    if (activeSlots.length >= 2) {
      return {
        reason: 'Kuota jadwal tanggal ini telah penuh (maks. 2 sesi)',
        isFullDayBlocked: true,
      };
    }
    return null;
  }, [eventDate, schedule, bookings, bookedSlots]);

  // Step 3 - Payment Plan, Method, Proof Upload & Terms
  const [paymentPlan, setPaymentPlan] = useState<'dp' | 'full'>('dp');
  const [paymentMethod, setPaymentMethod] = useState<
    'transfer_bank' | 'virtual_account' | 'qris'
  >('transfer_bank');
  const bankAccounts = useMemo(() => {
    const source = cashAccounts && cashAccounts.length > 0 ? cashAccounts : store.getCashAccounts();
    return source.filter(
      (acc) => acc.type === 'bank' && acc.isActive && acc.showInCheckout !== false
    );
  }, [cashAccounts]);
  const qrisAccounts = useMemo(() => {
    const source = cashAccounts && cashAccounts.length > 0 ? cashAccounts : store.getCashAccounts();
    return source.filter(
      (acc) => acc.type === 'qris' && acc.isActive && acc.showInCheckout !== false
    );
  }, [cashAccounts]);
  const [selectedBankId, setSelectedBankId] = useState<string>(() => bankAccounts[0]?.id || '');
  const [selectedQrisId, setSelectedQrisId] = useState<string>(() => qrisAccounts[0]?.id || '');
  const [copiedBankId, setCopiedBankId] = useState<string | null>(null);
  const [paymentSenderName, setPaymentSenderName] = useState<string>('');
  const [paymentReceiptUrl, setPaymentReceiptUrl] = useState<string>('');
  const [isUploadingReceipt, setIsUploadingReceipt] = useState<boolean>(false);
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [showFullTerms, setShowFullTerms] = useState<boolean>(false);

  useEffect(() => {
    if (bankAccounts.length === 0) {
      if (selectedBankId) setSelectedBankId('');
      return;
    }
    if (!selectedBankId || !bankAccounts.some((b) => b.id === selectedBankId)) {
      setSelectedBankId(bankAccounts[0].id);
    }
  }, [bankAccounts, selectedBankId]);

  useEffect(() => {
    if (qrisAccounts.length === 0) {
      if (selectedQrisId) setSelectedQrisId('');
      return;
    }
    if (!selectedQrisId || !qrisAccounts.some((q) => q.id === selectedQrisId)) {
      setSelectedQrisId(qrisAccounts[0].id);
    }
  }, [qrisAccounts, selectedQrisId]);

  const selectedBank = useMemo(
    () => bankAccounts.find((b) => b.id === selectedBankId) || bankAccounts[0] || null,
    [bankAccounts, selectedBankId]
  );

  const selectedQris = useMemo(
    () => qrisAccounts.find((q) => q.id === selectedQrisId) || qrisAccounts[0] || null,
    [qrisAccounts, selectedQrisId]
  );

  // Coupon & Promo Code
  const [couponCodeInput, setCouponCodeInput] = useState<string>('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>('');
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error' | null;
    message: string;
  }>({ type: null, message: '' });

  // Item breakdown & dynamic category detection (carrying add-ons)
  const resolvedItems: Array<BookingCartItem & { cartKey: string; basePrice: number }> = useMemo(() => {
    return cartItems.map((item) => {
      const div =
        item.serviceDivision ||
        getPackageDivision({
          id: item.packageId,
          name: item.name,
          category: item.category,
          serviceDivision: item.serviceDivision,
          price: item.price,
          durationHours: item.durationHours || 0,
          downPaymentMin: 0,
          description: '',
          inclusions: [],
        });
      const unitPrice = getCartItemUnitPrice(item);
      return {
        cartKey: item.cartItemId || item.packageId,
        basePrice: item.price,
        packageId: item.packageId,
        name: item.name,
        division: div,
        unitPrice,
        quantity: item.quantity,
        subtotal: unitPrice * item.quantity,
        addons: item.addons,
      };
    });
  }, [cartItems]);

  const hasDecorItems = useMemo(
    () => resolvedItems.some((i) => i.division === 'decor'),
    [resolvedItems]
  );
  const hasMakeupItems = useMemo(
    () => resolvedItems.some((i) => i.division !== 'decor'),
    [resolvedItems]
  );

  const decorTotal = useMemo(
    () => resolvedItems.filter((i) => i.division === 'decor').reduce((s, i) => s + i.subtotal, 0),
    [resolvedItems]
  );
  const nonDecorCartTotal = useMemo(
    () => resolvedItems.filter((i) => i.division !== 'decor').reduce((s, i) => s + i.subtotal, 0),
    [resolvedItems]
  );
  const extraMakeupTotal = additionalMakeupCount * EXTRA_MAKEUP_FEE_PER_PERSON;
  const grossSubtotal = decorTotal + nonDecorCartTotal + extraMakeupTotal;

  const resolvedCategory: BookingCategory = useMemo(() => {
    const hasMakeupOrExtra =
      resolvedItems.some((i) => i.division !== 'decor') || additionalMakeupCount > 0;
    if (hasDecorItems && hasMakeupOrExtra) return 'both';
    if (hasDecorItems) return 'decor';
    return 'makeup';
  }, [hasDecorItems, resolvedItems, additionalMakeupCount]);

  const promoResult = useMemo(() => {
    if (!appliedCouponCode) {
      return calculatePromoDiscount({
        subtotal: grossSubtotal,
        category: resolvedCategory,
        packageId: resolvedItems[0]?.packageId,
        promotions,
      });
    }
    return calculatePromoDiscount({
      subtotal: grossSubtotal,
      category: resolvedCategory,
      packageId: resolvedItems[0]?.packageId,
      couponCode: appliedCouponCode,
      promotions,
    });
  }, [grossSubtotal, resolvedCategory, resolvedItems, appliedCouponCode, promotions]);

  const discountAmount = promoResult.isValid ? promoResult.discount : 0;
  const netTotal = Math.max(0, grossSubtotal - discountAmount);

  const defaultDpPercentage = profile.dpPercentage || 30;
  const primaryPackageId = resolvedItems[0]?.packageId;
  const matchedPkg = packages.find((p) => p.id === primaryPackageId);
  const specificMinDp = matchedPkg && matchedPkg.downPaymentMin > 0 ? matchedPkg.downPaymentMin : 0;

  const dpAmount = specificMinDp > 0 
    ? Math.min(netTotal, specificMinDp) 
    : Math.round((netTotal * defaultDpPercentage) / 100);
  const dpPercentageLabel = specificMinDp > 0 
    ? `Min. ${formatRupiah(specificMinDp)}` 
    : `${defaultDpPercentage}%`;
  const amountDueNow = paymentPlan === 'full' ? netTotal : dpAmount;
  const remainingAmount = Math.max(0, netTotal - amountDueNow);

  const activePublicCoupons = useMemo(() => {
    return promotions.filter((p) => p.type === 'coupon' && p.isActive && p.code);
  }, [promotions]);

  const handleApplyCoupon = (codeToApply?: string) => {
    const targetCode = (codeToApply || couponCodeInput).trim().toUpperCase();
    if (!targetCode) {
      setCouponFeedback({ type: 'error', message: 'Silakan masukkan kode kupon terlebih dahulu.' });
      return;
    }

    const testRes = calculatePromoDiscount({
      subtotal: grossSubtotal,
      category: resolvedCategory,
      packageId: resolvedItems[0]?.packageId,
      couponCode: targetCode,
      promotions,
    });

    if (testRes.isValid) {
      setAppliedCouponCode(targetCode);
      setCouponFeedback({
        type: 'success',
        message: testRes.message || `Kupon ${targetCode} berhasil diterapkan!`,
      });
    } else {
      setCouponFeedback({
        type: 'error',
        message: testRes.message || 'Kode kupon tidak valid atau tidak memenuhi syarat.',
      });
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCouponCode('');
    setCouponCodeInput('');
    setCouponFeedback({ type: null, message: '' });
  };

  const handleCopyAccount = (id: string, num?: string) => {
    if (!num) return;
    navigator.clipboard.writeText(num);
    setCopiedBankId(id);
    setTimeout(() => setCopiedBankId(null), 2500);
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'look' | 'moodboard' | 'receipt'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const setLoading =
      target === 'look'
        ? setIsUploadingLook
        : target === 'moodboard'
        ? setIsUploadingMoodboard
        : setIsUploadingReceipt;
    const setUrl =
      target === 'look'
        ? setLookReferenceUrl
        : target === 'moodboard'
        ? setDecorMoodboardUrl
        : setPaymentReceiptUrl;

    setLoading(true);
    setStepError('');
    try {
      const uploaded = await uploadPublicMediaAsset(file, {
        folder: target === 'receipt' ? 'receipts' : 'checkout',
        maxWidth: 1200,
        quality: 0.84,
      });
      setUrl(uploaded.url);
    } catch (err: unknown) {
      setStepError(
        err instanceof Error ? err.message : 'Gagal mengunggah gambar. Silakan coba lagi.'
      );
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [stepError, setStepError] = useState<string>('');

  const goToStep = (targetStep: 1 | 2 | 3) => {
    setStepError('');
    setCurrentStep(targetStep);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNextFromStep1 = () => {
    setStepError('');
    if (resolvedItems.length === 0) {
      setStepError('Keranjang layanan masih kosong. Tambahkan minimal 1 layanan sebelum melanjutkan.');
      return;
    }
    goToStep(2);
  };

  const validateStep2 = (): string | null => {
    if (!clientName.trim()) {
      return 'Nama lengkap pemesan wajib diisi.';
    }
    const normalizedPhone = normalizeIndonesianPhone(clientPhone);
    if (!normalizedPhone || normalizedPhone.length < 9) {
      return 'Nomor WhatsApp tidak valid. Masukkan nomor HP Indonesia yang aktif.';
    }
    if (!eventDate) {
      return 'Tanggal acara wajib dipilih terlebih dahulu.';
    }
    if (isDateBlocked) {
      return `Tanggal ${eventDate} tidak tersedia: ${isDateBlocked.reason}`;
    }
    if (!eventLocation.trim()) {
      return 'Alamat lengkap lokasi acara wajib diisi.';
    }
    return null;
  };

  const handleNextFromStep2 = () => {
    const err = validateStep2();
    if (err) {
      setStepError(err);
      return;
    }
    goToStep(3);
  };

  const handleSubmitCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');

    if (resolvedItems.length === 0) {
      setStepError('Keranjang layanan masih kosong.');
      setCurrentStep(1);
      return;
    }

    const step2Err = validateStep2();
    if (step2Err) {
      setStepError(step2Err);
      setCurrentStep(2);
      return;
    }

    if (!termsAccepted) {
      setStepError('Mohon centang persetujuan Syarat & Ketentuan Layanan sebelum mengunci jadwal.');
      return;
    }

    const normalizedPhone = normalizeIndonesianPhone(clientPhone);
    setIsSubmitting(true);

    try {
      const createdAt = new Date().toISOString();
      const clientCode = resolveClientCode(
        bookings,
        normalizedPhone,
        clientEmail.trim() || undefined,
        createdAt,
        clientName.trim()
      );
      const soCode = generateNextDocumentCode('SO', bookings, createdAt);
      const invoiceCode = generateNextDocumentCode('IN', bookings, createdAt);

      const primaryItem = resolvedItems[0];
      const summaryServiceName =
        resolvedItems.length > 1
          ? resolvedItems
              .map((i) => (i.quantity > 1 ? `${i.name} (x${i.quantity})` : i.name))
              .join(' + ')
          : primaryItem.quantity > 1
          ? `${primaryItem.name} (x${primaryItem.quantity})`
          : primaryItem.name;

      const decorNames = resolvedItems
        .filter((i) => i.division === 'decor')
        .map((i) => (i.quantity > 1 ? `${i.name} (x${i.quantity})` : i.name))
        .join(', ');

      const resolvedEventType =
        decorEventPreset === 'Lainnya'
          ? decorCustomEventType.trim() || 'Acara Khusus'
          : decorEventPreset;
      const parsedDecorWidth = parseFloat(decorWidthMeters);
      const validDecorWidth =
        hasDecorItems && !Number.isNaN(parsedDecorWidth) && parsedDecorWidth > 0
          ? parsedDecorWidth
          : undefined;

      const normalizedSosmed = socialMediaHandle.trim()
        ? socialMediaHandle.trim().startsWith('@')
          ? socialMediaHandle.trim()
          : `@${socialMediaHandle.trim()}`
        : undefined;

      const cleanCartItems: BookingCartItem[] = resolvedItems.map(
        ({ cartKey: _k, basePrice: _b, ...rest }) => rest
      );

      const selectedMethodLabel =
        paymentMethod === 'virtual_account'
          ? `Virtual Account ${selectedBank?.name || 'BCA / Mandiri'}`
          : paymentMethod === 'qris'
          ? selectedQris?.name || 'QRIS Resmi'
          : selectedBank
          ? `${selectedBank.name}${selectedBank.accountNumber ? ` (${selectedBank.accountNumber})` : ''}`
          : undefined;

      const newBooking: Booking = {
        id: `book-${Date.now()}`,
        bookingCode: soCode,
        inCode: invoiceCode,
        clientCode,
        soCode,
        bookingCategory: resolvedCategory,
        decorEventType: resolvedEventType,
        decorWidthMeters: validDecorWidth,
        decorColorTheme: hasDecorItems && decorColorTheme.trim() ? decorColorTheme.trim() : undefined,
        decorLoadingTime: hasDecorItems && decorLoadingTime.trim() ? decorLoadingTime.trim() : undefined,
        decorMoodboardUrl: hasDecorItems && decorMoodboardUrl ? decorMoodboardUrl : undefined,
        readyTime: hasMakeupItems && readyTime ? readyTime : undefined,
        hairOrHijabStyle: hasMakeupItems && hairOrHijabStyle ? hairOrHijabStyle : undefined,
        skinNotes: hasMakeupItems && skinNotes.trim() ? skinNotes.trim() : undefined,
        lookReferenceUrl: hasMakeupItems && lookReferenceUrl ? lookReferenceUrl : undefined,
        partnerName: partnerName.trim() || undefined,
        additionalMakeupCount,
        socialMediaHandle: normalizedSosmed,
        decorPackageId: resolvedItems.find((i) => i.division === 'decor')?.packageId,
        decorPackageName: decorNames || undefined,
        decorPrice: decorTotal,
        makeupPrice: nonDecorCartTotal,
        cartItems: cleanCartItems,
        paymentPlan,
        paymentMethod,
        termsAccepted: true,
        selectedBankAccountId:
          paymentMethod === 'qris' ? selectedQris?.id : selectedBank?.id,
        selectedBankName: selectedMethodLabel,
        paymentSenderName: paymentSenderName.trim() || undefined,
        paymentReceiptUrl: paymentReceiptUrl || undefined,
        paymentReceiptDate: paymentReceiptUrl ? createdAt : undefined,
        clientName: clientName.trim(),
        clientPhone: normalizedPhone,
        clientEmail: clientEmail.trim() || undefined,
        serviceId: primaryItem.packageId,
        serviceName: summaryServiceName,
        eventDate,
        eventTime,
        eventLocation: eventLocation.trim(),
        eventLocationMapsUrl: eventLocationMapsUrl.trim() || selectedRegion.mapsUrl || undefined,
        eventLocationLatitude: selectedRegion.latitude || undefined,
        eventLocationLongitude: selectedRegion.longitude || undefined,
        estimatedDistanceKm,
        guestCount:
          resolvedItems
            .filter((i) => i.division !== 'decor')
            .reduce((s, i) => s + i.quantity, 0) +
            additionalMakeupCount || 1,
        estimatedGuests: (() => {
          const n = Math.round(Number(estimatedGuests));
          return Number.isFinite(n) && n > 0 ? Math.min(50000, n) : undefined;
        })(),
        notes: notes.trim() || undefined,
        subtotalPrice: grossSubtotal,
        discount: discountAmount,
        promoCode: appliedCouponCode || promoResult.appliedPromo?.code || undefined,
        promoId: promoResult.appliedPromo?.id,
        totalPrice: netTotal,
        dpPaid: 0,
        paymentStatus: 'unpaid',
        status: 'pending',
        createdAt,
        reminderStatus: {
          confirmationSent: false,
          h3Sent: false,
          h1Sent: false,
          h0Sent: false,
        },
        reminderLogs: [],
      };

      const authToken = getAuthToken();
      const authUser = getAuthUser();
      const isStaffCaller = Boolean(
        authUser && ['Super Admin', 'Owner', 'Admin'].includes(authUser.role)
      );
      const orderCreatedTpl = getEffectiveTemplateForBooking(
        'order_created',
        settings,
        newBooking,
        profile
      );

      if (authToken && isStaffCaller && settings?.autoSendConfirmation && orderCreatedTpl.enabled) {
        const fonnteRes = await sendFonnteMessage(
          authToken,
          newBooking.clientPhone,
          orderCreatedTpl.rendered
        );
        if (fonnteRes.status) {
          newBooking.reminderStatus.confirmationSent = true;
          newBooking.reminderLogs?.push({
            id: `log-${Date.now()}`,
            timestamp: new Date().toISOString(),
            type: 'order_created',
            channel: 'fonnte_api',
            recipientPhone: newBooking.clientPhone,
            recipientName: newBooking.clientName,
            status: 'delivered',
            snippet: `Notifikasi pesanan dibuat terkirim via WhatsApp otomatis (${newBooking.soCode || newBooking.bookingCode})`,
          });
        }
      }

      const savedToDb = await onBookingCreated(newBooking);
      if (savedToDb === false) {
        setStepError(
          store.getSyncStatus().dbSyncError ||
            'Gagal menyimpan pesanan. Periksa koneksi internet Anda dan coba lagi.'
        );
        return;
      }

      store.rememberRecentOrder(newBooking);

      if (promoResult.appliedPromo && authToken && isStaffCaller) {
        const promo = promoResult.appliedPromo;
        store.updatePromotion({
          ...promo,
          usageCount: (promo.usageCount || 0) + 1,
        });
      }

      onClearCart();
      onOrderCompleted(newBooking);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses pesanan.';
      setStepError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderOrderSummaryDetails = () => (
    <div className="space-y-3 text-xs text-stone-600">
      {/* Live Schedule & Client Preview when filled */}
      {(eventDate || clientName.trim() || decorEventPreset) && (
        <div className="p-3 bg-stone-50 rounded-xl border border-stone-200/70 text-[11px] text-stone-600 space-y-1">
          {clientName.trim() && (
            <p className="font-semibold text-stone-900 truncate">
              {clientName} {clientPhone ? `· ${clientPhone}` : ''}
            </p>
          )}
          {eventDate && (
            <p>
              {formatIndonesianDate(eventDate)}
              {hasMakeupItems && eventTime ? ` · Mulai ${eventTime} ${tzLabel}` : ''}
            </p>
          )}
          <p className="text-stone-500">
            Acara: {decorEventPreset === 'Lainnya' ? decorCustomEventType || 'Khusus' : decorEventPreset}
            {hasDecorItems && decorWidthMeters ? ` · Area ${decorWidthMeters}m` : ''}
            {Number(estimatedGuests) > 0
              ? ` · Estimasi ${Number(estimatedGuests).toLocaleString('id-ID')} tamu`
              : ''}
            {estimatedDistanceKm !== undefined
              ? ` · Jarak ± ${formatDistanceKm(estimatedDistanceKm)}`
              : ''}
          </p>
        </div>
      )}

      <div className="space-y-2.5">
        {resolvedItems.map((item) => (
          <div key={item.cartKey} className="space-y-0.5">
            <div className="flex justify-between items-start gap-2">
              <span className="text-stone-900 font-medium leading-snug">
                {item.name} {item.quantity > 1 ? `(x${item.quantity})` : ''}
              </span>
              <span className="financial-amount text-stone-900 shrink-0 font-semibold">
                {formatRupiah(item.subtotal)}
              </span>
            </div>
            {item.addons && item.addons.length > 0 && (
              <ul className="pl-2.5 border-l border-stone-200 space-y-0.5 text-[11px] text-stone-500">
                {item.addons.map((addon) => (
                  <li key={addon.id} className="flex justify-between gap-2">
                    <span className="truncate">+ {addon.name}</span>
                    <span className="financial-amount shrink-0">
                      {formatRupiah(addon.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}

        {additionalMakeupCount > 0 && (
          <div className="flex justify-between items-center gap-2">
            <span>Tambahan Rias ({additionalMakeupCount} orang)</span>
            <span className="financial-amount text-stone-900 shrink-0">
              {formatRupiah(extraMakeupTotal)}
            </span>
          </div>
        )}

        {discountAmount > 0 && (
          <div className="flex justify-between items-center text-emerald-700 font-medium">
            <span>
              Potongan Kupon{appliedCouponCode ? ` (${appliedCouponCode})` : ''}
            </span>
            <span className="financial-amount font-semibold">
              - {formatRupiah(discountAmount)}
            </span>
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-stone-100 flex justify-between items-center text-sm font-semibold text-stone-900">
        <span>Total Biaya Layanan</span>
        <span className="financial-amount text-lg font-semibold">
          {formatRupiah(netTotal)}
        </span>
      </div>

      <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-1.5">
        <div className="flex justify-between items-center text-xs text-amber-900 font-semibold">
          <span>
            {paymentPlan === 'full'
              ? 'Bayar Lunas Sekarang (100%)'
              : `Bayar DP Sekarang (${dpPercentageLabel})`}
          </span>
          <span className="financial-amount text-sm font-semibold">
            {formatRupiah(amountDueNow)}
          </span>
        </div>
        <div className="flex justify-between items-center text-[11px] text-stone-500">
          <span>Sisa Pelunasan</span>
          <span className="financial-amount">{formatRupiah(remainingAmount)}</span>
        </div>
      </div>
    </div>
  );

  const cleanedTerms = Array.isArray(profile.termsAndConditions)
    ? profile.termsAndConditions.map((t) => String(t || '').trim()).filter(Boolean)
    : [];
  const termsList =
    cleanedTerms.length > 0
      ? cleanedTerms
      : [
          `Pembayaran DP (${dpPercentageLabel}) mengikat dan mengunci slot jadwal Anda di sistem kalender kami.`,
          'Pelunasan wajib dilakukan selambat-lambatnya H-3 sebelum hari pelaksanaan acara.',
          'Reschedule jadwal diperkenankan maksimal 1x hingga H-14 sebelum acara sesuai ketersediaan slot.',
        ];

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-20 text-stone-900">
      {/* Top Breadcrumb Bar */}
      <div className="bg-white border-b border-stone-200/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-stone-500">
            <button
              type="button"
              onClick={onNavigateHome}
              className="hover:text-stone-950 font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Katalog</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-stone-900">Booking &amp; Checkout</span>
          </div>

          <span className="font-serif text-sm text-stone-900 hidden sm:inline">
            {profile.atelierName}
          </span>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-7">
        {/* Title & Compact Connected Stepper */}
        <div className="mb-6 sm:mb-7 flex flex-col md:flex-row md:items-end md:justify-between gap-4 pb-5 border-b border-stone-200/80">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-normal text-stone-900 [text-wrap:balance]">
              Formulir Pemesanan Layanan
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              Lengkapi rincian acara dan kunci jadwal Anda dalam 3 langkah terstruktur.
            </p>
          </div>

          {/* Compact Connected Stepper (Dotted Line with Arrow: .... -> ....) */}
          <nav
            aria-label="Tahapan Booking"
            className="inline-flex items-center bg-white px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl border border-stone-200/90 shadow-2xs self-start md:self-auto shrink-0 max-w-full overflow-x-auto"
          >
            {CHECKOUT_STEPS.map((item, idx) => {
              const isActive = currentStep === item.step;
              const isDone = currentStep > item.step;
              const isClickable = isDone || (item.step === 1 && currentStep !== 1);

              return (
                <React.Fragment key={item.step}>
                  {idx > 0 && (
                    <div
                      className="flex items-center gap-1 text-stone-300 px-1 sm:px-2 shrink-0 select-none"
                      aria-hidden="true"
                    >
                      <span className="w-3 sm:w-6 border-t-2 border-dotted border-stone-300" />
                      <ArrowRight className="w-3 h-3 text-stone-400 shrink-0" />
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!isClickable && !isActive}
                    onClick={() => {
                      if (isClickable) goToStep(item.step);
                    }}
                    className={`inline-flex items-center gap-1.5 sm:gap-2 py-1 px-1.5 sm:px-2 rounded-lg text-left transition-all shrink-0 ${
                      isActive
                        ? 'text-stone-900 font-semibold'
                        : isDone
                        ? 'text-emerald-700 hover:text-emerald-800 cursor-pointer font-medium'
                        : isClickable
                        ? 'text-stone-600 hover:text-stone-900 cursor-pointer'
                        : 'text-stone-400 cursor-default'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 sm:w-5.5 sm:h-5.5 rounded-full font-mono text-[10px] font-bold flex items-center justify-center shrink-0 transition-transform ${
                        isActive
                          ? 'bg-stone-900 text-white ring-2 ring-stone-900/20 shadow-2xs'
                          : isDone
                          ? 'bg-emerald-600 text-white'
                          : 'bg-stone-100 text-stone-500 border border-stone-200'
                      }`}
                    >
                      {isDone ? <Check className="w-3 h-3 stroke-[2.5]" /> : item.numberLabel}
                    </span>
                    <span className="text-[11px] sm:text-xs tracking-tight whitespace-nowrap">
                      {item.title}
                    </span>
                  </button>
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        {stepError && (
          <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{stepError}</span>
          </div>
        )}

        <form onSubmit={handleSubmitCheckout}>
          {/* MOBILE COLLAPSIBLE ORDER SUMMARY (Always visible on mobile across Steps 1-3) */}
          <div className="lg:hidden mb-5 bg-white rounded-2xl border border-stone-200/90 overflow-hidden">
            <button
              type="button"
              onClick={() => setMobileSummaryOpen((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left bg-white hover:bg-stone-50/80 transition-colors"
            >
              <div className="min-w-0">
                <span className="text-[11px] text-stone-500 block">
                  Ringkasan Pesanan ({resolvedItems.reduce((s, i) => s + i.quantity, 0)} item)
                </span>
                <span className="financial-amount text-base font-semibold text-stone-900">
                  {formatRupiah(netTotal)}
                  <span className="text-[11px] font-sans font-normal text-amber-800 ml-1.5">
                    ({paymentPlan === 'full' ? 'Lunas' : `DP ${formatRupiah(amountDueNow)}`})
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-1 text-xs font-medium text-stone-700 shrink-0">
                <span>{mobileSummaryOpen ? 'Tutup' : 'Rincian'}</span>
                {mobileSummaryOpen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </div>
            </button>

            {mobileSummaryOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-stone-100">
                {renderOrderSummaryDetails()}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            {/* LEFT COLUMN: Active Step Content (7 cols on desktop across all steps) */}
            <div className="lg:col-span-7 space-y-5">
              {/* ============================================================
                  STEP 1: REVIEW PESANAN
                 ============================================================ */}
              {currentStep === 1 && (
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 space-y-5">
                  <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                    <div>
                      <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900">
                        01. Review Pesanan Layanan
                      </h2>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Periksa kembali paket, add-on, dan jumlah layanan sebelum mengisi detail acara.
                      </p>
                    </div>
                    <span className="text-xs font-sans text-stone-600 tabular-nums">
                      {resolvedItems.reduce((s, i) => s + i.quantity, 0)} Item
                    </span>
                  </div>

                  {resolvedItems.length === 0 ? (
                    <div className="p-6 bg-stone-50 rounded-xl border border-stone-200/70 text-center space-y-2">
                      <ShoppingBag className="w-6 h-6 text-stone-400 mx-auto" />
                      <p className="text-xs text-stone-600">
                        Keranjang layanan masih kosong. Pilih layanan dari daftar kategori di bawah ini.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100">
                      {resolvedItems.map((item) => (
                        <div key={item.cartKey} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] text-stone-500 flex items-center gap-1.5">
                                <span>{getDivisionDisplayName(item.division)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="financial-amount">
                            Dasar {formatRupiah(item.basePrice)}
                                </span>
                              </div>
                              <p className="text-sm font-semibold text-stone-900 truncate mt-0.5">
                                {item.name}
                              </p>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <div className="inline-flex items-center border border-stone-200 rounded-lg bg-stone-50 h-8">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCartQuantity(item.cartKey, item.quantity - 1)
                                  }
                                  className="w-8 h-8 flex items-center justify-center text-stone-700 hover:bg-stone-200/60 rounded-l-lg"
                                  aria-label={`Kurangi ${item.name}`}
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-7 text-center font-sans text-xs font-semibold tabular-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCartQuantity(item.cartKey, item.quantity + 1)
                                  }
                                  className="w-8 h-8 flex items-center justify-center text-stone-700 hover:bg-stone-200/60 rounded-r-lg"
                                  aria-label={`Tambah ${item.name}`}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <span className="financial-amount text-xs sm:text-sm font-semibold text-stone-900 w-24 text-right">
                                {formatRupiah(item.subtotal)}
                              </span>

                              <button
                                type="button"
                                onClick={() => onRemoveCartItem(item.cartKey)}
                                className="w-8 h-8 flex items-center justify-center text-stone-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                                title="Hapus dari keranjang"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {item.addons && item.addons.length > 0 && (
                            <div className="pl-3 border-l-2 border-stone-200 space-y-1">
                              {item.addons.map((addon) => (
                                <div
                                  key={addon.id}
                                  className="flex items-center justify-between gap-2 text-[11px] text-stone-600"
                                >
                                  <span>+ {addon.name}</span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="financial-amount text-amber-900">
                                      + {formatRupiah(addon.price)}
                                    </span>
                                    {onRemoveCartAddon && (
                                      <button
                                        type="button"
                                        onClick={() => onRemoveCartAddon(item.cartKey, addon.id)}
                                        className="text-stone-400 hover:text-rose-600 transition-colors"
                                        title="Hapus add-on"
                                        aria-label={`Hapus add-on ${addon.name}`}
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick Add Package Across All Service Categories */}
                  {packages.length > 0 && (
                    <div className="pt-3 border-t border-stone-100 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label className="text-xs font-medium text-stone-700">
                          Tambah Layanan / Paket Lainnya
                        </label>
                        {activeServiceCategories.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg">
                            {[
                              { id: 'all', name: 'Semua' },
                              ...activeServiceCategories,
                            ].map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setQuickAddDivisionFilter(cat.id)}
                                className={`h-7 px-2.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                                  quickAddDivisionFilter === cat.id
                                    ? 'bg-white text-stone-900 shadow-2xs'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                {cat.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <select
                          value={quickAddPkgId}
                          onChange={(e) => setQuickAddPkgId(e.target.value)}
                          className="flex-1 min-w-0 h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        >
                          {filteredQuickAddPackages.map((pkg) => {
                            const div = pkg.serviceDivision || getPackageDivision(pkg);
                            return (
                              <option key={pkg.id} value={pkg.id}>
                                [{getDivisionDisplayName(div)}] {pkg.name} — {formatRupiah(pkg.price)}
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const found = packages.find((p) => p.id === quickAddPkgId);
                            if (found) onAddPackageToCart(found);
                          }}
                          className="h-9 px-3.5 bg-stone-100 hover:bg-stone-200 text-stone-900 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Step 1 Footer Actions */}
                  <div className="pt-2 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={handleNextFromStep1}
                      className="w-full sm:w-auto h-9 px-5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                    >
                      <span>Lanjut Isi Data Acara</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* ============================================================
                  STEP 2: DETAIL ACARA (Bagian 1 Umum + Bagian 2 Teknis Dinamis)
                 ============================================================ */}
              {currentStep === 2 && (
                <div className="space-y-5">
                  {/* BAGIAN 1: DATA UMUM */}
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 space-y-4">
                    <div className="pb-3 border-b border-stone-100">
                      <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-800 block">
                        Bagian 1 · Cukup Diisi Sekali
                      </span>
                      <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900 mt-0.5">
                        Data Umum &amp; Lokasi Acara
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Nama Lengkap Pemesan *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Contoh: Nadia Salsabila"
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          No. WhatsApp Aktif *
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="081234567890"
                          value={clientPhone}
                          onChange={(e) => setClientPhone(e.target.value)}
                          className="w-full h-9 px-3 text-xs font-sans tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Tanggal Acara *
                        </label>
                        <input
                          type="date"
                          required
                          min={todayStr}
                          value={eventDate}
                          onChange={(e) => setEventDate(e.target.value)}
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Jenis Acara *
                        </label>
                        <select
                          value={decorEventPreset}
                          onChange={(e) => setDecorEventPreset(e.target.value)}
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        >
                          {eventOptions.map((evName) => (
                            <option key={evName} value={evName}>
                              {evName}
                            </option>
                          ))}
                          <option value="Lainnya">Acara Lainnya...</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Estimasi Tamu (Orang)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50000}
                          inputMode="numeric"
                          placeholder="Contoh: 300"
                          value={estimatedGuests}
                          onChange={(e) => setEstimatedGuests(e.target.value)}
                          className="w-full h-9 px-3 text-xs font-sans tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      </div>
                    </div>

                    {decorEventPreset === 'Lainnya' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Sebutkan Jenis Acara Anda
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Ulang Tahun, Aqiqah, Gathering Kantor"
                          value={decorCustomEventType}
                          onChange={(e) => setDecorCustomEventType(e.target.value)}
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      </div>
                    )}

                    {isDateBlocked && (
                      <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>
                          Perhatian: <strong>{isDateBlocked.reason}</strong>. Pilih tanggal lain atau konsultasi via WhatsApp.
                        </span>
                      </div>
                    )}

                    {/* Wilayah & Alamat Venue */}
                    <div className="pt-2 border-t border-stone-100 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-700">
                          Alamat Venue &amp; Link Google Maps
                        </span>
                        {estimatedDistanceKm !== undefined && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 tabular-nums">
                            ± {formatDistanceKm(estimatedDistanceKm)}
                          </span>
                        )}
                      </div>

                      <WilayahSelector
                        variant="public"
                        province={selectedRegion.province}
                        city={selectedRegion.city}
                        district={selectedRegion.district}
                        village={selectedRegion.village}
                        originLat={profile.latitude}
                        originLng={profile.longitude}
                        originLabel={profile.city || profile.atelierName}
                        onSelect={(result) => {
                          setSelectedRegion({
                            province: result.province,
                            city: result.city,
                            district: result.district,
                            village: result.village,
                            latitude: result.latitude,
                            longitude: result.longitude,
                            mapsUrl: result.mapsUrl,
                          });
                          const parts = [
                            result.village ? `Kel. ${result.village}` : null,
                            result.district ? `Kec. ${result.district}` : null,
                            result.city,
                            result.province,
                          ].filter(Boolean);
                          const locText = parts.join(', ');
                          if (locText) {
                            setEventLocation((prev) => {
                              if (!prev.trim()) return locText;
                              if (lastAutoRegionText && prev.includes(lastAutoRegionText)) {
                                return prev.replace(lastAutoRegionText, locText);
                              }
                              if (prev.includes(locText)) return prev;
                              return `${prev.trim().replace(/,\s*$/, '')}, ${locText}`;
                            });
                            setLastAutoRegionText(locText);
                          }
                          if (result.mapsUrl) {
                            setEventLocationMapsUrl(result.mapsUrl);
                          }
                        }}
                      />

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Alamat Lengkap Venue / Rumah *
                        </label>
                        <textarea
                          required
                          rows={2}
                          placeholder="Contoh: Gedung Sasana Kriya Ballroom 1, Jl. Melati No. 12, Jakarta Selatan"
                          value={eventLocation}
                          onChange={(e) => setEventLocation(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Link Google Maps Venue (Opsional)
                        </label>
                        <div className="relative">
                          <MapPin className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="url"
                            placeholder="https://maps.google.com/?q=..."
                            value={eventLocationMapsUrl}
                            onChange={(e) => setEventLocationMapsUrl(e.target.value)}
                            className="w-full h-9 pl-8 pr-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                          />
                        </div>
                      </div>

                      {/* Optional Extra Contact Fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-medium text-stone-600 mb-1">
                            Nama Pasangan / PJ (Opsional)
                          </label>
                          <input
                            type="text"
                            placeholder="Reza Pratama"
                            value={partnerName}
                            onChange={(e) => setPartnerName(e.target.value)}
                            className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-stone-600 mb-1">
                            Email (Opsional)
                          </label>
                          <input
                            type="email"
                            placeholder="nadia@example.com"
                            value={clientEmail}
                            onChange={(e) => setClientEmail(e.target.value)}
                            className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-stone-600 mb-1">
                            Instagram (Opsional)
                          </label>
                          <input
                            type="text"
                            placeholder="@nadia.salsabila"
                            value={socialMediaHandle}
                            onChange={(e) => setSocialMediaHandle(e.target.value)}
                            className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* BAGIAN 2: DETAIL TEKNIS DINAMIS (Otomatis sesuai isi keranjang) */}
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 space-y-5">
                    <div className="pb-3 border-b border-stone-100">
                      <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-800 block">
                        Bagian 2 · Menyesuaikan Layanan di Keranjang
                      </span>
                      <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900 mt-0.5">
                        Detail Teknis Pelaksanaan
                      </h2>
                    </div>

                    {/* BLOCK A: JIKA ADA ITEM MUA */}
                    {hasMakeupItems && (
                      <div className="p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/80 space-y-3.5">
                        <div className="flex items-center justify-between border-b border-stone-200/70 pb-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-900">
                            Detail Teknis Tata Rias (MUA)
                          </h3>
                          <span className="text-[11px] text-stone-500">Sesuai paket rias</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Jam Mulai Rias ({tzLabel}) *
                            </label>
                            <input
                              type="time"
                              required
                              value={eventTime}
                              onChange={(e) => setEventTime(e.target.value)}
                              className="w-full h-9 px-3 text-xs font-sans tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Target Jam Ready / Selesai ({tzLabel})
                            </label>
                            <input
                              type="time"
                              value={readyTime}
                              onChange={(e) => setReadyTime(e.target.value)}
                              className="w-full h-9 px-3 text-xs font-sans tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Pilihan Hijab / Hairdo
                            </label>
                            <select
                              value={hairOrHijabStyle}
                              onChange={(e) => setHairOrHijabStyle(e.target.value)}
                              className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            >
                              {HIJAB_HAIRDO_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Jumlah Rias Tambahan (+{formatRupiah(EXTRA_MAKEUP_FEE_PER_PERSON)}/org)
                            </label>
                            <div className="flex items-center justify-between h-9 px-3 bg-white border border-stone-200 rounded-lg">
                              <span className="text-[11px] text-stone-500">Keluarga / Bridesmaid</span>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setAdditionalMakeupCount((c) => Math.max(0, c - 1))}
                                  className="w-6 h-6 rounded border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-bold flex items-center justify-center"
                                >
                                  -
                                </button>
                                <span className="w-6 text-center font-sans text-xs font-semibold tabular-nums">
                                  {additionalMakeupCount}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setAdditionalMakeupCount((c) => c + 1)}
                                  className="w-6 h-6 rounded border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-bold flex items-center justify-center"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Catatan Kondisi Kulit (Opsional)
                          </label>
                          <input
                            type="text"
                            placeholder="Contoh: Berminyak di T-zone, sensitif, bekas jerawat, atau alergi bahan tertentu"
                            value={skinNotes}
                            onChange={(e) => setSkinNotes(e.target.value)}
                            className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                          />
                        </div>

                        {/* Upload Referensi Look */}
                        <div className="space-y-2">
                          <label className="block text-[11px] font-semibold text-stone-700">
                            Upload Referensi Look Makeup (Opsional)
                          </label>
                          {lookReferenceUrl ? (
                            <div className="flex items-center gap-3 p-2.5 bg-white border border-stone-200 rounded-xl">
                              <img
                                src={lookReferenceUrl}
                                alt="Referensi Look Makeup"
                                className="w-16 h-16 rounded-lg object-cover border border-stone-100 shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-stone-800 truncate">
                                  Referensi look berhasil dilampirkan
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setLookReferenceUrl('')}
                                  className="text-[11px] text-rose-600 hover:underline mt-0.5"
                                >
                                  Hapus gambar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="h-9 px-3.5 bg-white hover:bg-stone-50 border border-dashed border-stone-300 rounded-lg text-xs text-stone-700 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                              <Upload className="w-3.5 h-3.5 text-stone-500" />
                              <span>
                                {isUploadingLook ? 'Memproses foto...' : 'Pilih Foto Referensi Look'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={isUploadingLook}
                                onChange={(e) => handleImageUpload(e, 'look')}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    )}

                    {/* BLOCK B: JIKA ADA ITEM DEKORASI */}
                    {hasDecorItems && (
                      <div className="p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/80 space-y-3.5">
                        <div className="flex items-center justify-between border-b border-stone-200/70 pb-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-900">
                            Detail Teknis Dekorasi &amp; Pelaminan
                          </h3>
                          <span className="text-[11px] text-stone-500">Sesuai paket dekorasi</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Estimasi Lebar Area (Meter)
                            </label>
                            <input
                              type="number"
                              min="1"
                              max="50"
                              step="0.5"
                              placeholder="6"
                              value={decorWidthMeters}
                              onChange={(e) => setDecorWidthMeters(e.target.value)}
                              className="w-full h-9 px-3 text-xs font-sans tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Tema Warna Dekorasi
                            </label>
                            <input
                              type="text"
                              placeholder="Ivory, Sage & Gold"
                              value={decorColorTheme}
                              onChange={(e) => setDecorColorTheme(e.target.value)}
                              className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Jadwal Loading Barang
                            </label>
                            <input
                              type="text"
                              placeholder={`H-1 Malam (21:00 ${tzLabel})`}
                              value={decorLoadingTime}
                              onChange={(e) => setDecorLoadingTime(e.target.value)}
                              className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            />
                          </div>
                        </div>

                        {!hasMakeupItems && (
                          <div>
                            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                              Jam Mulai Acara / Siap Digunakan ({tzLabel}) *
                            </label>
                            <input
                              type="time"
                              required
                              value={eventTime}
                              onChange={(e) => setEventTime(e.target.value)}
                              className="w-full sm:w-48 h-9 px-3 text-xs font-sans tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            />
                          </div>
                        )}

                        {/* Upload Moodboard Dekorasi */}
                        <div className="space-y-2">
                          <label className="block text-[11px] font-semibold text-stone-700">
                            Upload Moodboard / Referensi Venue (Opsional)
                          </label>
                          {decorMoodboardUrl ? (
                            <div className="flex items-center gap-3 p-2.5 bg-white border border-stone-200 rounded-xl">
                              <img
                                src={decorMoodboardUrl}
                                alt="Moodboard Dekorasi"
                                className="w-16 h-16 rounded-lg object-cover border border-stone-100 shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-stone-800 truncate">
                                  Moodboard dekorasi berhasil dilampirkan
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setDecorMoodboardUrl('')}
                                  className="text-[11px] text-rose-600 hover:underline mt-0.5"
                                >
                                  Hapus gambar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="h-9 px-3.5 bg-white hover:bg-stone-50 border border-dashed border-stone-300 rounded-lg text-xs text-stone-700 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                              <Upload className="w-3.5 h-3.5 text-stone-500" />
                              <span>
                                {isUploadingMoodboard
                                  ? 'Memproses gambar...'
                                  : 'Pilih Foto Moodboard Dekorasi'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={isUploadingMoodboard}
                                onChange={(e) => handleImageUpload(e, 'moodboard')}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Catatan Lapangan Umum */}
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Catatan Tambahan untuk Tim Pelaksana (Opsional)
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Contoh: Akses lift barang lewat basement, ruangan rias di lantai 2, dsb."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                      />
                    </div>

                    {/* Step 2 Footer Actions */}
                    <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => goToStep(1)}
                        className="h-9 px-4 border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Kembali ke Review</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleNextFromStep2}
                        className="h-9 px-5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <span>Lanjut ke Pembayaran</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================
                  STEP 3: PEMBAYARAN TRANSPARAN & KONFIRMASI JADWAL
                 ============================================================ */}
              {currentStep === 3 && (
                <div className="space-y-5">
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 space-y-5">
                    <div className="pb-3 border-b border-stone-100">
                      <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900">
                        03. Pembayaran &amp; Konfirmasi Jadwal
                      </h2>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Pilih skema DP atau Lunas dan metode pembayaran. Bukti transfer diunggah di tab Pembayaran setelah SO terbentuk.
                      </p>
                    </div>

                    {/* Coupon Input */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
                        <Tag className="w-4 h-4 text-amber-700" />
                        <span>Kode Kupon &amp; Voucher Promo (Opsional)</span>
                      </div>

                      {appliedCouponCode ? (
                        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-bold text-emerald-900">
                              Kupon Aktif: {appliedCouponCode}
                            </p>
                            <p className="text-[11px] text-emerald-700 tabular-nums">
                              Hemat {formatRupiah(discountAmount)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleRemoveCoupon}
                            className="px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50 font-medium rounded-lg"
                          >
                            Hapus
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="Masukkan Kode Kupon"
                              value={couponCodeInput}
                              onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                              className="flex-1 h-9 px-3 text-xs font-mono uppercase border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                            />
                            <button
                              type="button"
                              onClick={() => handleApplyCoupon()}
                              className="h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium rounded-lg transition-colors shrink-0"
                            >
                              Terapkan
                            </button>
                          </div>
                          {couponFeedback.message && (
                            <p
                              className={`text-[11px] ${
                                couponFeedback.type === 'success'
                                  ? 'text-emerald-700'
                                  : 'text-rose-600'
                              }`}
                            >
                              {couponFeedback.message}
                            </p>
                          )}
                        </div>
                      )}

                      {activePublicCoupons.length > 0 && !appliedCouponCode && (
                        <div className="flex flex-wrap gap-1.5">
                          {activePublicCoupons.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setCouponCodeInput(c.code || '');
                                handleApplyCoupon(c.code);
                              }}
                              className="h-7 px-2.5 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-900 text-[11px] font-medium transition-colors flex items-center gap-1"
                            >
                              <Sparkles className="w-3 h-3 text-amber-700" />
                              <span className="font-mono font-bold">{c.code}</span>
                              <span aria-hidden="true" className="text-stone-400">·</span>
                              <span>
                                {c.discountType === 'percentage'
                                  ? `${c.discountValue}% OFF`
                                  : `${formatRupiah(c.discountValue)} OFF`}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Opsi Skema Pembayaran (Radio Cards) */}
                    <div className="pt-3 border-t border-stone-100 space-y-3">
                      <span className="text-xs font-semibold text-stone-800 block">
                        Pilih Skema Pembayaran
                      </span>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label
                          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                            paymentPlan === 'dp'
                              ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                              : 'border-stone-200 hover:border-stone-300 bg-white'
                          }`}
                        >
                          <input
                            type="radio"
                            name="paymentPlan"
                            checked={paymentPlan === 'dp'}
                            onChange={() => setPaymentPlan('dp')}
                            className="mt-0.5 w-4 h-4 accent-stone-900 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-semibold text-stone-900 block">
                              Bayar DP ({dpPercentageLabel})
                            </span>
                            <span className="text-sm financial-amount text-amber-800 font-semibold mt-0.5 block">
                              Bayar sekarang: {formatRupiah(dpAmount)}
                            </span>
                            <span className="text-[11px] text-stone-500 mt-0.5 block tabular-nums">
                              Sisa pelunasan: {formatRupiah(Math.max(0, netTotal - dpAmount))}
                            </span>
                          </div>
                        </label>

                        <label
                          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                            paymentPlan === 'full'
                              ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                              : 'border-stone-200 hover:border-stone-300 bg-white'
                          }`}
                        >
                          <input
                            type="radio"
                            name="paymentPlan"
                            checked={paymentPlan === 'full'}
                            onChange={() => setPaymentPlan('full')}
                            className="mt-0.5 w-4 h-4 accent-stone-900 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-semibold text-stone-900 block">
                              Bayar Lunas (100%)
                            </span>
                            <span className="text-sm financial-amount text-emerald-700 font-semibold mt-0.5 block">
                              Total penuh: {formatRupiah(netTotal)}
                            </span>
                            <span className="text-[11px] text-stone-500 mt-0.5 block">
                              Bebas sisa pelunasan sebelum Hari-H
                            </span>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Metode Pembayaran: Transfer Bank / Virtual Account / QRIS */}
                    <div className="pt-3 border-t border-stone-100 space-y-3">
                      <span className="text-xs font-semibold text-stone-800 block">
                        Metode Pembayaran
                      </span>

                      {(() => {
                        const availableMethods = [
                          ...(bankAccounts.length > 0 ? [
                            { id: 'transfer_bank' as const, label: 'Transfer Bank', icon: Building2 },
                            { id: 'virtual_account' as const, label: 'Virtual Account', icon: CreditCard },
                          ] : []),
                          ...(qrisAccounts.length > 0 ? [
                            { id: 'qris' as const, label: 'QRIS', icon: QrCode },
                          ] : []),
                        ];

                        if (availableMethods.length === 0) {
                          return (
                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                              Belum ada metode pembayaran aktif yang dikonfigurasi oleh admin.
                            </div>
                          );
                        }

                        return (
                          <div className={`grid grid-cols-${Math.min(availableMethods.length, 3)} gap-2`}>
                            {availableMethods.map((m) => {
                              const Icon = m.icon;
                              const active = paymentMethod === m.id;
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setPaymentMethod(m.id)}
                                  className={`h-10 px-2.5 rounded-xl border text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                                    active
                                      ? 'bg-stone-900 text-white border-stone-900 shadow-2xs'
                                      : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
                                  }`}
                                >
                                  <Icon className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{m.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })()}

                      {/* Instruksi Metode Pembayaran Terpilih */}
                      {paymentMethod === 'transfer_bank' && (
                        bankAccounts.length > 0 ? (
                          <div className="p-3.5 bg-[#FAF8F5] rounded-xl border border-stone-200/80 space-y-2.5">
                            <p className="text-[11px] text-stone-600 leading-relaxed">
                              Silakan transfer sebesar{' '}
                              <strong className="financial-amount font-semibold text-stone-900">
                                {formatRupiah(amountDueNow)}
                              </strong>{' '}
                              ke rekening resmi berikut. Setelah SO terbentuk, unggah bukti transfer pada tab Pembayaran.
                            </p>
                            <div className="space-y-2">
                              {bankAccounts.map((b) => {
                                const isSelected = selectedBank?.id === b.id;
                                return (
                                  <div
                                    key={b.id}
                                    onClick={() => setSelectedBankId(b.id)}
                                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer transition-all ${
                                      isSelected
                                        ? 'border-stone-900 bg-white ring-1 ring-stone-900/15'
                                        : 'border-stone-200 hover:border-stone-300 bg-white'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <span className="font-semibold text-stone-900 block">
                                        {b.name}
                                      </span>
                                      <span className="font-mono text-[11px] text-stone-600 tabular-nums">
                                        {b.accountNumber} · a/n {b.accountHolder}
                                      </span>
                                    </div>
                                    {b.accountNumber && (
                                      <button
                                        type="button"
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          handleCopyAccount(b.id, b.accountNumber);
                                        }}
                                        className="w-8 h-8 flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors shrink-0"
                                        title="Salin Nomor Rekening"
                                      >
                                        {copiedBankId === b.id ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <div className="p-3.5 bg-[#FAF8F5] rounded-xl border border-stone-200/80 text-[11px] text-stone-600 leading-relaxed">
                            Hubungi admin untuk informasi rekening transfer.
                          </div>
                        )
                      )}

                      {paymentMethod === 'virtual_account' && (
                        <div className="p-3.5 bg-[#FAF8F5] rounded-xl border border-stone-200/80 space-y-2.5">
                          <p className="text-[11px] text-stone-600 leading-relaxed">
                            Pilih bank Virtual Account di bawah, salin nomor VA, lalu selesaikan pembayaran sebesar{' '}
                            <strong className="financial-amount font-semibold text-stone-900">
                              {formatRupiah(amountDueNow)}
                            </strong>{' '}
                            melalui m-Banking atau ATM.
                          </p>
                          <div className="space-y-2">
                            {bankAccounts.length > 0 ? bankAccounts.map((b) => {
                              const vaCode = `88010${(b.accountNumber || '')
                                .replace(/[^0-9]/g, '')
                                .slice(-8)}`;
                              const isSelected = selectedBank?.id === b.id;
                              return (
                                <div
                                  key={b.id}
                                  onClick={() => setSelectedBankId(b.id)}
                                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer transition-all ${
                                    isSelected
                                      ? 'border-stone-900 bg-white ring-1 ring-stone-900/15'
                                      : 'border-stone-200 hover:border-stone-300 bg-white'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <span className="font-semibold text-stone-900 block">
                                      {b.name} Virtual Account
                                    </span>
                                    <span className="font-mono text-[11px] text-stone-700 tabular-nums">
                                      VA: {vaCode} · {profile.atelierName}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      handleCopyAccount(`va-${b.id}`, vaCode);
                                    }}
                                    className="w-8 h-8 flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors shrink-0"
                                    title="Salin Nomor Virtual Account"
                                  >
                                    {copiedBankId === `va-${b.id}` ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              );
                            }) : (
                              <div className="p-3 rounded-xl border border-stone-200 bg-white text-[11px] text-stone-600">
                                Hubungi admin untuk informasi rekening transfer.
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {paymentMethod === 'qris' && (
                        qrisAccounts.length > 0 ? (
                          <div className="p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/80 space-y-3">
                            {qrisAccounts.length > 1 && (
                              <div className="flex flex-wrap gap-2">
                                {qrisAccounts.map((q) => (
                                  <button
                                    key={q.id}
                                    type="button"
                                    onClick={() => setSelectedQrisId(q.id)}
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                                      selectedQris?.id === q.id
                                        ? 'border-stone-900 bg-stone-900 text-white'
                                        : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'
                                    }`}
                                  >
                                    {q.name}
                                  </button>
                                ))}
                              </div>
                            )}
                            <div className="flex flex-col sm:flex-row items-center gap-4">
                              <div className="w-40 h-40 p-2 bg-white rounded-xl border border-stone-200 shrink-0 flex flex-col items-center justify-center overflow-hidden">
                                {selectedQris?.qrisImageUrl ? (
                                  <img
                                    src={selectedQris.qrisImageUrl}
                                    alt={`QRIS ${selectedQris.name}`}
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <div className="text-center text-stone-400 space-y-1 p-2">
                                    <QrCode className="w-8 h-8 mx-auto" />
                                    <span className="text-[10px] block leading-tight">
                                      Gambar QRIS belum diunggah
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="text-center sm:text-left space-y-1.5 text-xs">
                                <span className="font-semibold text-stone-900 block">
                                  {selectedQris?.name || `QRIS Resmi · ${profile.atelierName}`}
                                </span>
                                {(selectedQris?.accountHolder || selectedQris?.accountNumber) && (
                                  <p className="text-[11px] font-mono text-stone-600">
                                    {selectedQris.accountHolder || ''}
                                    {selectedQris.accountHolder && selectedQris.accountNumber
                                      ? ' · '
                                      : ''}
                                    {selectedQris.accountNumber
                                      ? `NMID: ${selectedQris.accountNumber}`
                                      : ''}
                                  </p>
                                )}
                                <p className="text-[11px] text-stone-600 leading-relaxed">
                                  Scan melalui BCA Mobile, Mandiri Livin&apos;, GoPay, OVO, Dana, atau QRIS bank manapun dengan nominal{' '}
                                  <strong className="financial-amount font-semibold text-stone-900">
                                    {formatRupiah(amountDueNow)}
                                  </strong>
                                  .
                                </p>
                                <p className="text-[11px] text-stone-500">
                                  Setelah SO terbentuk, simpan screenshot dan kirimkan melalui tombol Upload Bukti Bayar pada tab Pembayaran.
                                </p>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3.5 bg-[#FAF8F5] rounded-xl border border-stone-200/80 text-[11px] text-stone-600 leading-relaxed">
                            Hubungi admin untuk informasi QRIS pembayaran.
                          </div>
                        )
                      )}
                    </div>

                    {/* Info Upload Bukti Pembayaran Setelah SO Terbentuk */}
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 leading-relaxed">
                      Setelah menekan <strong>Konfirmasi &amp; Kunci Jadwal</strong>, kode <strong>Sales Order (SO)</strong> Anda akan langsung terbentuk dan Anda diarahkan ke tab <strong>Pembayaran</strong> untuk mengunggah serta mengirim bukti transfer agar segera diverifikasi oleh admin &amp; owner.
                    </div>

                    {/* Checkbox Syarat & Ketentuan */}
                    <div className="pt-3 border-t border-stone-100 space-y-2.5">
                      <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FAF8F5] border border-stone-200/80 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={termsAccepted}
                          onChange={(e) => setTermsAccepted(e.target.checked)}
                          className="mt-0.5 w-4 h-4 rounded border-stone-300 accent-stone-900 shrink-0"
                        />
                        <div className="text-xs text-stone-700 leading-relaxed">
                          <span>
                            Saya menyetujui{' '}
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.preventDefault();
                                setShowFullTerms((prev) => !prev);
                              }}
                              className="font-semibold text-stone-900 underline hover:text-amber-900"
                            >
                              Syarat &amp; Ketentuan Layanan
                            </button>{' '}
                            mengenai ketentuan pembayaran DP ({dpPercentageLabel}), pelunasan, dan reschedule jadwal.
                          </span>
                        </div>
                      </label>

                      {showFullTerms && (
                        <ul className="p-3.5 bg-white border border-stone-200 rounded-xl space-y-1.5 text-[11px] text-stone-600 list-disc pl-6">
                          {termsList.map((term, idx) => (
                            <li key={idx}>{term}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Step 3 Footer Actions */}
                    <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => goToStep(2)}
                        className="h-9 px-4 border border-stone-200 hover:bg-stone-100 text-stone-700 text-xs font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Kembali ke Detail Acara</span>
                      </button>

                      <button
                        type="submit"
                        disabled={isSubmitting || resolvedItems.length === 0}
                        className="h-10 px-5 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white rounded-lg text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 shadow-xs"
                      >
                        <ShieldCheck className="w-4 h-4 text-amber-200 shrink-0" />
                        <span>
                          {isSubmitting ? 'Memproses Pesanan...' : 'Konfirmasi & Kunci Jadwal'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Sticky Order Summary Card on Desktop across ALL 3 Steps */}
            <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-20">
              <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-stone-100">
                  <h3 className="font-serif text-base font-semibold text-stone-900">
                    Ringkasan Pesanan
                  </h3>
                  <span className="text-[11px] font-mono text-stone-500">
                    Langkah {currentStep} / 3
                  </span>
                </div>

                {renderOrderSummaryDetails()}
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
