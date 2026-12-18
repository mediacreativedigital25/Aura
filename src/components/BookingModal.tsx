import React, { useState, useEffect, useMemo } from 'react';
import { getAuthToken } from '../lib/authSession';
import {
  ServicePackage,
  Booking,
  BookingCategory,
  MUAProfile,
  ScheduleBlock,
  IntegrationSettings,
  Promotion,
  ServiceCategoryItem,
  EventTypeItem,
} from '../types/mua';
import {
  formatRupiah,
  formatIndonesianDate,
  normalizeIndonesianPhone,
  generateBookingConfirmationMessage,
  createDirectWhatsAppUrl,
  sendFonnteMessage,
} from '../lib/fonnte';
import { getEffectiveTemplateForBooking } from '../lib/messageTemplates';
import {
  EXTRA_MAKEUP_FEE_PER_PERSON,
  getPackageDivision,
  resolveDynamicBookingCategoryLabel,
} from '../lib/bookingCategories';
import { generateNextDocumentCode, resolveClientCode } from '../lib/documentCodes';
import { store, calculatePromoDiscount, BookedSlotSummary } from '../lib/store';
import {
  X,
  Check,
  CheckCircle,
  MessageCircle,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Sparkles,
  Layers,
  Navigation,
  Tag,
  Calendar,
  User,
  MapPin,
  Minus,
  Plus,
} from 'lucide-react';
import { WilayahSelector } from './common/WilayahSelector';

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  packages: ServicePackage[];
  profile: MUAProfile;
  schedule: ScheduleBlock[];
  settings: IntegrationSettings;
  preSelectedPackage?: ServicePackage | null;
  preSelectedDate?: string;
  existingBookings?: Booking[];
  bookedSlots?: BookedSlotSummary[] | null;
  promotions?: Promotion[];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  onBookingCreated: (booking: Booking) => void | boolean | Promise<boolean>;
  variant?: 'public' | 'admin';
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  packages,
  profile,
  schedule,
  settings,
  preSelectedPackage,
  preSelectedDate,
  existingBookings,
  bookedSlots,
  promotions = [],
  serviceCategories,
  eventTypes,
  onBookingCreated,
  variant = 'public',
}) => {
  const isAdmin = variant === 'admin';
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const sourceCategories =
    serviceCategories !== undefined ? serviceCategories : store.getServiceCategories();
  const activeServiceCategories = useMemo(
    () => sourceCategories.filter((c) => c.isActive),
    [sourceCategories]
  );
  const hasActiveCategories = activeServiceCategories.length > 0;
  const decorCategoryObj = activeServiceCategories.find((c) => c.id === 'decor');
  const makeupCategoryObj = activeServiceCategories.find((c) => c.id === 'makeup');
  const hasDecorCategory = Boolean(decorCategoryObj);
  const hasMakeupCategory = Boolean(makeupCategoryObj);

  const sourceEventTypes = eventTypes !== undefined ? eventTypes : store.getEventTypes();
  const activeEventTypes = useMemo(
    () => sourceEventTypes.filter((e) => e.isActive),
    [sourceEventTypes]
  );

  const makeupPackages = useMemo(
    () => packages.filter((p) => (p.serviceDivision || getPackageDivision(p)) !== 'decor'),
    [packages]
  );
  const decorPackages = useMemo(
    () => packages.filter((p) => (p.serviceDivision || getPackageDivision(p)) === 'decor'),
    [packages]
  );

  // Dynamic category selection state
  const [includeDecor, setIncludeDecor] = useState<boolean>(hasDecorCategory);
  const [includeMakeup, setIncludeMakeup] = useState<boolean>(hasMakeupCategory);
  const [selectedCustomCategoryId, setSelectedCustomCategoryId] = useState<string>('');

  // General (blank-category / custom-category) package selection
  const [selectedGeneralPkgId, setSelectedGeneralPkgId] = useState<string>(
    packages[0]?.id || 'custom'
  );
  const [customServiceName, setCustomServiceName] = useState<string>('');
  const [customServicePrice, setCustomServicePrice] = useState<number>(0);

  // Decor Fields
  const [decorEventPreset, setDecorEventPreset] = useState<string>(
    () => activeEventTypes[0]?.name || 'Wedding'
  );
  const [decorCustomEventType, setDecorCustomEventType] = useState<string>('');
  const [decorWidthMeters, setDecorWidthMeters] = useState<string>('6');
  const [selectedDecorPkgId, setSelectedDecorPkgId] = useState<string>(
    decorPackages[0]?.id || 'custom'
  );
  const [customDecorPrice, setCustomDecorPrice] = useState<number>(3500000);

  // Makeup Fields
  const [selectedMakeupPkgId, setSelectedMakeupPkgId] = useState<string>(
    makeupPackages[0]?.id || packages[0]?.id || ''
  );
  const [additionalMakeupCount, setAdditionalMakeupCount] = useState<number>(0);

  // Schedule & Client Fields
  const [eventDate, setEventDate] = useState<string>(
    preSelectedDate || new Date().toISOString().split('T')[0]
  );
  const [akadTime, setAkadTime] = useState<string>('08:00');
  const [eventTime, setEventTime] = useState<string>('06:00');
  const [clientName, setClientName] = useState<string>('');
  const [partnerName, setPartnerName] = useState<string>('');
  const [parentsName, setParentsName] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>('');
  const [socialMediaHandle, setSocialMediaHandle] = useState<string>('');
  const [clientEmail, setClientEmail] = useState<string>('');
  const [eventLocation, setEventLocation] = useState<string>('');
  const [showWilayahHelper, setShowWilayahHelper] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');

  // Submission Status & Coupon State
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null);
  const [fonnteStatusMessage, setFonnteStatusMessage] = useState<string>('');
  const [couponCodeInput, setCouponCodeInput] = useState<string>('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>('');
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error' | null;
    message: string;
  }>({ type: null, message: '' });

  useEffect(() => {
    if (!isOpen) return;

    const currentMakeupPkgs = packages.filter(
      (p) => (p.serviceDivision || getPackageDivision(p)) !== 'decor'
    );
    const currentDecorPkgs = packages.filter(
      (p) => (p.serviceDivision || getPackageDivision(p)) === 'decor'
    );

    setStep(1);
    setClientName('');
    setPartnerName('');
    setParentsName('');
    setClientPhone('');
    setSocialMediaHandle('');
    setClientEmail('');
    setEventLocation('');
    setShowWilayahHelper(false);
    setAdditionalMakeupCount(0);
    setNotes('');
    setCreatedBooking(null);
    setSubmitError('');
    setFonnteStatusMessage('');
    setCouponCodeInput('');
    setAppliedCouponCode('');
    setCouponFeedback({ type: null, message: '' });
    setEventDate(preSelectedDate || new Date().toISOString().split('T')[0]);
    setAkadTime('08:00');
    setEventTime('06:00');
    setCustomServiceName('');
    setCustomServicePrice(0);

    const defaultEventName = activeEventTypes[0]?.name || 'Wedding';
    setDecorEventPreset(defaultEventName);
    setDecorCustomEventType('');
    setDecorWidthMeters('6');

    if (hasActiveCategories) {
      if (preSelectedPackage) {
        const div = preSelectedPackage.serviceDivision || getPackageDivision(preSelectedPackage);
        if (hasDecorCategory && div === 'decor') {
          setIncludeDecor(true);
          setIncludeMakeup(false);
          setSelectedDecorPkgId(preSelectedPackage.id);
          setSelectedMakeupPkgId(currentMakeupPkgs[0]?.id || '');
          const matchedEvent = activeEventTypes.find(
            (ev) => ev.id === preSelectedPackage.category
          );
          setDecorEventPreset(matchedEvent?.name || defaultEventName);
          if (preSelectedPackage.category === 'engagement') setDecorWidthMeters('4');
          else if (preSelectedPackage.category === 'event') setDecorWidthMeters('3');
          else setDecorWidthMeters('6');
        } else if (hasMakeupCategory && div !== 'decor') {
          setIncludeDecor(false);
          setIncludeMakeup(true);
          setSelectedMakeupPkgId(preSelectedPackage.id);
          setSelectedDecorPkgId(currentDecorPkgs[0]?.id || 'custom');
        } else {
          setIncludeDecor(hasDecorCategory);
          setIncludeMakeup(hasMakeupCategory);
          setSelectedCustomCategoryId(
            activeServiceCategories.find((c) => c.id === div)?.id ||
              activeServiceCategories[0]?.id ||
              ''
          );
          setSelectedGeneralPkgId(preSelectedPackage.id);
        }
      } else {
        setIncludeDecor(hasDecorCategory);
        setIncludeMakeup(hasMakeupCategory);
        setSelectedCustomCategoryId(activeServiceCategories[0]?.id || '');
        setSelectedDecorPkgId(currentDecorPkgs[0]?.id || 'custom');
        setSelectedMakeupPkgId(currentMakeupPkgs[0]?.id || packages[0]?.id || '');
        setSelectedGeneralPkgId(packages[0]?.id || 'custom');
      }
    } else {
      setIncludeDecor(false);
      setIncludeMakeup(false);
      setSelectedCustomCategoryId('');
      setSelectedGeneralPkgId(preSelectedPackage?.id || packages[0]?.id || 'custom');
    }
  }, [isOpen, preSelectedPackage, preSelectedDate, packages, hasActiveCategories, hasDecorCategory, hasMakeupCategory]);

  const useStructuredDecorMakeup =
    hasActiveCategories && (hasDecorCategory || hasMakeupCategory);
  const effectiveDecorSelected = hasDecorCategory && includeDecor;
  const effectiveMakeupSelected = hasMakeupCategory && includeMakeup;

  const bookingCategory: BookingCategory = useStructuredDecorMakeup
    ? effectiveDecorSelected && effectiveMakeupSelected
      ? 'both'
      : effectiveDecorSelected
      ? 'decor'
      : 'makeup'
    : 'makeup';

  const selectedDecorPkg =
    selectedDecorPkgId !== 'custom'
      ? decorPackages.find((p) => p.id === selectedDecorPkgId) || decorPackages[0]
      : undefined;
  const selectedMakeupPkg =
    makeupPackages.find((p) => p.id === selectedMakeupPkgId) ||
    makeupPackages[0] ||
    packages[0];

  const generalFilteredPackages = useMemo(() => {
    if (!hasActiveCategories || !selectedCustomCategoryId || useStructuredDecorMakeup) {
      return packages;
    }
    const matching = packages.filter(
      (p) => (p.serviceDivision || getPackageDivision(p)) === selectedCustomCategoryId
    );
    return matching.length > 0 ? matching : packages;
  }, [packages, hasActiveCategories, selectedCustomCategoryId, useStructuredDecorMakeup]);

  const selectedGeneralPkg =
    selectedGeneralPkgId !== 'custom'
      ? generalFilteredPackages.find((p) => p.id === selectedGeneralPkgId) ||
        packages.find((p) => p.id === selectedGeneralPkgId)
      : undefined;

  const decorPrice = effectiveDecorSelected
    ? selectedDecorPkg
      ? selectedDecorPkg.price
      : Math.max(0, customDecorPrice)
    : 0;

  const makeupBasePrice = useStructuredDecorMakeup
    ? effectiveMakeupSelected
      ? selectedMakeupPkg?.price || 0
      : 0
    : selectedGeneralPkg
    ? selectedGeneralPkg.price
    : Math.max(0, customServicePrice);

  const extraMakeupTotal = additionalMakeupCount * EXTRA_MAKEUP_FEE_PER_PERSON;
  const totalMakeupPrice = makeupBasePrice + extraMakeupTotal;
  const grossTotalPrice = decorPrice + totalMakeupPrice;

  const activePromos = promotions || [];
  const promoResult = useMemo(() => {
    return calculatePromoDiscount({
      subtotal: grossTotalPrice,
      category: bookingCategory,
      packageId:
        (useStructuredDecorMakeup
          ? selectedMakeupPkg?.id || selectedDecorPkg?.id
          : selectedGeneralPkg?.id) || undefined,
      couponCode: appliedCouponCode || undefined,
      promotions: activePromos,
    });
  }, [
    grossTotalPrice,
    bookingCategory,
    useStructuredDecorMakeup,
    selectedMakeupPkg?.id,
    selectedDecorPkg?.id,
    selectedGeneralPkg?.id,
    appliedCouponCode,
    activePromos,
  ]);

  if (!isOpen) return null;

  const discountAmount = promoResult.isValid ? promoResult.discount : 0;
  const totalPrice = Math.max(0, grossTotalPrice - discountAmount);
  const downPayment = Math.round(totalPrice * (profile.dpPercentage / 100));

  const resolvedDecorEventType =
    decorEventPreset === 'Lainnya'
      ? decorCustomEventType.trim() || 'Lainnya'
      : decorEventPreset;
  const parsedDecorWidth = parseFloat(decorWidthMeters);
  const validDecorWidth =
    effectiveDecorSelected && !Number.isNaN(parsedDecorWidth) && parsedDecorWidth > 0
      ? parsedDecorWidth
      : undefined;

  const handleToggleCategoryCard = (catId: string) => {
    if (catId === 'decor') {
      if (effectiveDecorSelected && !effectiveMakeupSelected) return;
      setIncludeDecor((prev) => !prev);
      return;
    }
    if (catId === 'makeup') {
      if (effectiveMakeupSelected && !effectiveDecorSelected) return;
      setIncludeMakeup((prev) => !prev);
      return;
    }
    setSelectedCustomCategoryId(catId);
    const matching = packages.filter(
      (p) => (p.serviceDivision || getPackageDivision(p)) === catId
    );
    setSelectedGeneralPkgId(matching[0]?.id || 'custom');
  };

  // Date availability checks
  const isDateBlocked = schedule.some(
    (s) => s.date === eventDate && s.isFullDayBlocked
  );
  const activeBookedSlots = bookedSlots !== undefined ? bookedSlots : store.getBookedSlots();
  const referenceBookingsForAvailability = existingBookings || store.getBookings();
  const confirmedBookingsOnDate = Array.isArray(activeBookedSlots)
    ? activeBookedSlots
        .filter(
          (s) =>
            s.eventDate === eventDate &&
            s.status !== 'cancelled' &&
            (Boolean(s.hasBlCode) ||
              s.status === 'confirmed' ||
              s.status === 'reminder_sent' ||
              s.status === 'completed')
        )
        .map((s) => ({ eventTime: s.eventTime || '08:00' }))
    : referenceBookingsForAvailability.filter(
        (b) =>
          b.eventDate === eventDate &&
          b.status !== 'cancelled' &&
          (Boolean(b.blCode) ||
            b.status === 'confirmed' ||
            b.status === 'reminder_sent' ||
            b.status === 'completed')
      );
  const isDateFullyBooked = confirmedBookingsOnDate.length >= 2;

  const handleNextToDetails = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (isDateBlocked) {
      setSubmitError('Maaf, tanggal yang Anda pilih sedang diblokir / libur di studio kami.');
      return;
    }
    if (isDateFullyBooked) {
      setSubmitError('Maaf, kuota jadwal terkonfirmasi pada tanggal tersebut sudah penuh.');
      return;
    }
    if (effectiveDecorSelected && (!validDecorWidth || validDecorWidth <= 0)) {
      setSubmitError('Mohon isi lebar area dekorasi dalam meter.');
      return;
    }
    if (!useStructuredDecorMakeup && selectedGeneralPkgId === 'custom' && !customServiceName.trim()) {
      setSubmitError('Mohon isi nama layanan atau pilih paket yang tersedia.');
      return;
    }
    setStep(2);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!clientName.trim() || !clientPhone.trim() || !eventLocation.trim()) {
      setSubmitError('Mohon lengkapi nama, nomor WhatsApp aktif, dan alamat lokasi acara.');
      return;
    }

    setIsSubmitting(true);

    const createdAt = new Date().toISOString();
    const referenceBookings = existingBookings || store.getBookings();
    const normalizedPhone = normalizeIndonesianPhone(clientPhone);
    const clientCode = resolveClientCode(
      referenceBookings,
      normalizedPhone,
      clientEmail.trim() || undefined,
      createdAt,
      clientName.trim()
    );
    const soCode = generateNextDocumentCode('SO', referenceBookings, createdAt);
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const bookingCode = soCode || `MUA-${new Date().getFullYear()}-${randomSuffix}`;

    const decorNameLabel = effectiveDecorSelected
      ? selectedDecorPkg?.name ||
        `Dekorasi ${resolvedDecorEventType}${validDecorWidth ? ` (${validDecorWidth}m)` : ''}`
      : undefined;

    let primaryServiceId = 'pkg-custom';
    let combinedServiceName = 'Reservasi Layanan';

    if (useStructuredDecorMakeup) {
      primaryServiceId =
        effectiveMakeupSelected && selectedMakeupPkg
          ? selectedMakeupPkg.id
          : selectedDecorPkg?.id || 'pkg-custom-decor';
      combinedServiceName =
        bookingCategory === 'both'
          ? `${decorNameLabel} + ${selectedMakeupPkg?.name || makeupCategoryObj?.name || 'Makeup'}`
          : bookingCategory === 'decor'
          ? decorNameLabel || decorCategoryObj?.name || 'Dekorasi'
          : selectedMakeupPkg?.name || makeupCategoryObj?.name || 'Makeup';
    } else {
      primaryServiceId = selectedGeneralPkg?.id || 'pkg-custom';
      combinedServiceName =
        selectedGeneralPkg?.name || customServiceName.trim() || 'Reservasi Layanan';
    }

    const newBooking: Booking = {
      id: `booking-${Date.now()}`,
      bookingCode,
      clientCode,
      soCode,
      bookingCategory: useStructuredDecorMakeup
        ? bookingCategory
        : ((selectedCustomCategoryId || undefined) as BookingCategory | undefined),
      decorEventType: effectiveDecorSelected ? resolvedDecorEventType : undefined,
      decorWidthMeters: validDecorWidth,
      partnerName: partnerName.trim() || undefined,
      parentsName: parentsName.trim() || undefined,
      akadTime: akadTime || undefined,
      additionalMakeupCount,
      socialMediaHandle: socialMediaHandle.trim() || undefined,
      decorPackageId: effectiveDecorSelected ? selectedDecorPkg?.id || 'custom' : undefined,
      decorPackageName: decorNameLabel,
      decorPrice: effectiveDecorSelected ? decorPrice : 0,
      makeupPrice: useStructuredDecorMakeup
        ? effectiveMakeupSelected
          ? makeupBasePrice
          : 0
        : makeupBasePrice,
      clientName: clientName.trim(),
      clientPhone: normalizedPhone,
      clientEmail: clientEmail.trim() || undefined,
      serviceId: primaryServiceId,
      serviceName: combinedServiceName,
      eventDate,
      eventTime,
      eventLocation: eventLocation.trim(),
      guestCount:
        (useStructuredDecorMakeup ? (effectiveMakeupSelected ? 1 : 0) : 1) +
          additionalMakeupCount || 1,
      notes: notes.trim() || undefined,
      subtotalPrice: grossTotalPrice,
      discount: discountAmount,
      promoCode: appliedCouponCode || undefined,
      promoId: promoResult.appliedPromo?.id,
      totalPrice,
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

    const staffAuthToken = getAuthToken();
    const orderCreatedTpl = getEffectiveTemplateForBooking(
      'order_created',
      settings,
      newBooking,
      profile
    );

    if (staffAuthToken && settings.autoSendConfirmation && orderCreatedTpl.enabled) {
      const fonnteRes = await sendFonnteMessage(
        staffAuthToken,
        newBooking.clientPhone,
        orderCreatedTpl.rendered
      );

      if (fonnteRes.status) {
        setFonnteStatusMessage(
          'Notifikasi pesanan berhasil dikirim ke WhatsApp melalui Fonnte Gateway.'
        );
        newBooking.reminderStatus.confirmationSent = true;
        newBooking.reminderLogs?.push({
          id: `log-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: 'order_created',
          channel: 'fonnte_api',
          recipientPhone: newBooking.clientPhone,
          recipientName: newBooking.clientName,
          status: 'delivered',
          snippet: `Notifikasi pesanan dibuat terkirim via Fonnte Server (${newBooking.soCode || newBooking.bookingCode})`,
        });
      } else {
        setFonnteStatusMessage(
          'Jadwal berhasil dicatat di sistem. Anda dapat mengirim konfirmasi cepat melalui tombol WhatsApp di bawah.'
        );
      }
    } else if (settings.autoSendConfirmation && orderCreatedTpl.enabled) {
      setFonnteStatusMessage(
        'Jadwal berhasil dicatat di server. Konfirmasi otomatis akan dikirim bila gateway WhatsApp aktif, atau gunakan tombol WhatsApp di bawah.'
      );
    } else {
      setFonnteStatusMessage(
        'Jadwal berhasil dicatat di sistem. Silakan teruskan rincian reservasi ke WhatsApp Studio.'
      );
    }

    const savedToDb = await onBookingCreated(newBooking);
    if (savedToDb === false) {
      setSubmitError(
        store.getSyncStatus().dbSyncError ||
          'Gagal menyimpan reservasi ke database. Periksa koneksi dan coba lagi.'
      );
      setIsSubmitting(false);
      return;
    }
    if (promoResult.appliedPromo && staffAuthToken) {
      store.updatePromotion({
        ...promoResult.appliedPromo,
        usageCount: (promoResult.appliedPromo.usageCount || 0) + 1,
      });
    }
    setCreatedBooking(newBooking);
    setIsSubmitting(false);
    setStep(3);
  };

  const handleResetAndClose = () => {
    setStep(1);
    setCreatedBooking(null);
    setFonnteStatusMessage('');
    onClose();
  };

  // Theme tokens
  const primaryBtnCls = isAdmin
    ? 'bg-[#1677FF] hover:bg-[#0958D9] disabled:bg-[#D9D9D9] text-white'
    : 'bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white';
  const secondaryBtnCls = isAdmin
    ? 'bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959]'
    : 'bg-white border border-stone-200 hover:border-stone-400 text-stone-700';
  const cardCls = isAdmin
    ? 'p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1]'
    : 'p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/90';
  const inputCls = isAdmin
    ? 'w-full h-10 px-3 bg-white border border-[#E6EBF1] rounded-lg text-xs text-[#262626] placeholder:text-[#BFBFBF] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15 transition-colors'
    : 'w-full h-11 px-3 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200 transition-colors';
  const labelCls = isAdmin
    ? 'block text-[11px] font-semibold text-[#595959] mb-1.5'
    : 'block text-[11px] font-semibold text-stone-700 mb-1.5';
  const sectionHeadingCls = isAdmin
    ? 'text-[11px] font-semibold uppercase tracking-wider text-[#262626] flex items-center gap-1.5'
    : 'text-[11px] font-semibold uppercase tracking-wider text-stone-800 flex items-center gap-1.5';

  const summaryCategoryLabel = hasActiveCategories
    ? useStructuredDecorMakeup
      ? bookingCategory === 'both'
        ? `${decorCategoryObj?.name || 'Decor'} & ${makeupCategoryObj?.name || 'Makeup'}`
        : bookingCategory === 'decor'
        ? decorCategoryObj?.name || 'Decor'
        : makeupCategoryObj?.name || 'Makeup'
      : activeServiceCategories.find((c) => c.id === selectedCustomCategoryId)?.name || ''
    : '';

  const stepsMeta = [
    { num: 1 as const, label: 'Layanan & Jadwal' },
    { num: 2 as const, label: 'Data Pemesan' },
    { num: 3 as const, label: 'Selesai' },
  ];

  const createdCategoryLabel = createdBooking
    ? resolveDynamicBookingCategoryLabel(createdBooking, sourceCategories)
    : '';

  return (
    <div
      className={`fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto ${
        isAdmin ? 'bg-slate-900/50' : 'bg-stone-950/70'
      }`}
    >
      <div
        className={`relative bg-white max-w-2xl w-full shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col text-xs ${
          isAdmin ? 'rounded-xl border border-[#E6EBF1]' : 'rounded-2xl border border-stone-200'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between shrink-0 gap-3 px-6 py-4 bg-white border-b ${
            isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isAdmin ? 'bg-[#E6F4FF] text-[#1677FF]' : 'bg-stone-900 text-amber-200'
              }`}
            >
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                className={`truncate ${
                  isAdmin
                    ? 'font-sans text-base font-semibold tracking-tight text-[#262626] leading-snug'
                    : 'font-serif text-lg sm:text-xl text-stone-900 font-normal leading-snug'
                }`}
              >
                {step === 1
                  ? 'Formulir Reservasi Baru'
                  : step === 2
                  ? 'Lengkapi Data Pemesan'
                  : 'Reservasi Berhasil Dicatat'}
              </h3>
              <p className={`text-[11px] truncate ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                {step === 1
                  ? 'Pilih paket layanan, jadwal acara, dan kode promo bila ada.'
                  : step === 2
                  ? 'Pastikan nama, kontak WhatsApp, dan alamat acara sudah sesuai.'
                  : 'Rincian pesanan siap dikirimkan ke WhatsApp Studio.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors shrink-0 ${
              isAdmin
                ? 'text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5]'
                : 'text-stone-400 hover:text-stone-700 hover:bg-stone-100'
            }`}
            aria-label="Tutup Formulir"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Step Progress Stepper */}
        <div
          className={`px-6 py-3 shrink-0 border-b ${
            isAdmin ? 'bg-[#FAFAFA] border-[#F0F0F0]' : 'bg-[#FAF8F5] border-stone-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            {stepsMeta.map((item, idx) => {
              const isCompleted = step > item.num;
              const isCurrent = step === item.num;
              return (
                <React.Fragment key={item.num}>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold transition-colors ${
                        isCompleted
                          ? 'bg-[#52C41A] text-white'
                          : isCurrent
                          ? isAdmin
                            ? 'bg-[#1677FF] text-white'
                            : 'bg-stone-900 text-white'
                          : isAdmin
                          ? 'bg-[#F0F0F0] text-[#8C8C8C]'
                          : 'bg-stone-200 text-stone-500'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3.5 h-3.5" /> : item.num}
                    </span>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap hidden sm:inline ${
                        isCurrent
                          ? isAdmin
                            ? 'text-[#262626] font-semibold'
                            : 'text-stone-900 font-semibold'
                          : isCompleted
                          ? 'text-[#389E0D]'
                          : isAdmin
                          ? 'text-[#8C8C8C]'
                          : 'text-stone-400'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                  {idx < stepsMeta.length - 1 && (
                    <div
                      className={`flex-1 h-px ${
                        step > item.num
                          ? 'bg-[#52C41A]'
                          : isAdmin
                          ? 'bg-[#E6EBF1]'
                          : 'bg-stone-200'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto flex-1 p-6">
          {/* STEP 1 */}
          {step === 1 && (
            <form id="booking-step-1-form" onSubmit={handleNextToDetails} className="space-y-5">
              {/* Dynamic Category Cards (only when activeServiceCategories exist) */}
              {hasActiveCategories && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className={sectionHeadingCls}>
                      <Layers className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
                      <span>Pilih Kategori Layanan</span>
                    </h4>
                    {useStructuredDecorMakeup && hasDecorCategory && hasMakeupCategory && (
                      <span className={`text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                        Bisa pilih satu atau keduanya
                      </span>
                    )}
                  </div>

                  <div
                    className={`grid gap-2.5 ${
                      activeServiceCategories.length === 1
                        ? 'grid-cols-1'
                        : activeServiceCategories.length === 2
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : 'grid-cols-1 sm:grid-cols-3'
                    }`}
                  >
                    {activeServiceCategories.map((cat) => {
                      const isSelected =
                        cat.id === 'decor'
                          ? effectiveDecorSelected
                          : cat.id === 'makeup'
                          ? effectiveMakeupSelected
                          : selectedCustomCategoryId === cat.id;

                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleToggleCategoryCard(cat.id)}
                          className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2.5 ${
                            isSelected
                              ? isAdmin
                                ? 'border-[#1677FF] bg-[#E6F4FF]/60 ring-1 ring-[#1677FF]/15'
                                : 'border-stone-900 bg-[#FAF8F5] ring-1 ring-stone-900/10'
                              : isAdmin
                              ? 'border-[#E6EBF1] bg-white hover:border-[#91CAFF]'
                              : 'border-stone-200 bg-white hover:border-stone-300'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? isAdmin
                                    ? 'bg-[#1677FF] text-white'
                                    : 'bg-stone-900 text-amber-200'
                                  : isAdmin
                                  ? 'bg-[#F5F5F5] text-[#8C8C8C]'
                                  : 'bg-stone-100 text-stone-400'
                              }`}
                            >
                              {cat.id === 'decor' ? (
                                <Layers className="w-4 h-4" />
                              ) : (
                                <Sparkles className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <span
                                className={`font-semibold block truncate ${
                                  isAdmin ? 'text-[#262626]' : 'text-stone-900'
                                }`}
                              >
                                {cat.name}
                              </span>
                              {cat.description && (
                                <span
                                  className={`text-[11px] block truncate ${
                                    isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'
                                  }`}
                                >
                                  {cat.description}
                                </span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                              isSelected
                                ? isAdmin
                                  ? 'bg-[#1677FF] border-[#1677FF] text-white'
                                  : 'bg-stone-900 border-stone-900 text-white'
                                : isAdmin
                                ? 'bg-white border-[#D9D9D9]'
                                : 'bg-white border-stone-300'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* PACKAGE DETAILS */}
              {useStructuredDecorMakeup ? (
                <div className="space-y-3">
                  {/* Decor Panel */}
                  {effectiveDecorSelected && (
                    <div className={`${cardCls} space-y-3`}>
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/5">
                        <h4 className={sectionHeadingCls}>
                          <span>Rincian {decorCategoryObj?.name || 'Decor'}</span>
                        </h4>
                        <span className={`text-xs font-semibold tabular-nums ${isAdmin ? 'text-[#1677FF]' : 'text-stone-900'}`}>
                          {formatRupiah(decorPrice)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={labelCls}>Jenis Acara *</label>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              ...activeEventTypes.map((ev) => ({
                                id: ev.name,
                                label: ev.name,
                              })),
                              { id: 'Lainnya', label: 'Lainnya' },
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setDecorEventPreset(opt.id)}
                                className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                                  decorEventPreset === opt.id
                                    ? isAdmin
                                      ? 'bg-[#1677FF] text-white border-[#1677FF]'
                                      : 'bg-stone-900 text-white border-stone-900'
                                    : isAdmin
                                    ? 'bg-white text-[#595959] border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
                                    : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          {decorEventPreset === 'Lainnya' && (
                            <input
                              type="text"
                              required
                              placeholder="Tuliskan jenis acara..."
                              value={decorCustomEventType}
                              onChange={(e) => setDecorCustomEventType(e.target.value)}
                              className={`${inputCls} mt-2`}
                            />
                          )}
                        </div>

                        <div>
                          <label className={labelCls}>Lebar Area Dekorasi (Meter) *</label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              required
                              min="1"
                              max="50"
                              step="0.5"
                              placeholder="6"
                              value={decorWidthMeters}
                              onChange={(e) => setDecorWidthMeters(e.target.value)}
                              className={`${inputCls} font-semibold tabular-nums`}
                            />
                            <span
                              className={`h-10 px-3 rounded-lg border flex items-center text-[11px] font-medium shrink-0 ${
                                isAdmin
                                  ? 'bg-white border-[#E6EBF1] text-[#595959]'
                                  : 'bg-white border-stone-200 text-stone-600'
                              }`}
                            >
                              meter
                            </span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className={labelCls}>Paket {decorCategoryObj?.name || 'Decor'}</label>
                        <select
                          value={selectedDecorPkgId}
                          onChange={(e) => setSelectedDecorPkgId(e.target.value)}
                          className={inputCls}
                        >
                          {decorPackages.map((pkg) => (
                            <option key={pkg.id} value={pkg.id}>
                              {pkg.name} — {formatRupiah(pkg.price)}
                            </option>
                          ))}
                          <option value="custom">Kustom (Atur estimasi biaya sendiri)</option>
                        </select>
                      </div>

                      {selectedDecorPkgId === 'custom' && (
                        <div>
                          <label className={labelCls}>Estimasi Biaya Kustom (Rupiah)</label>
                          <input
                            type="number"
                            min={0}
                            step={100000}
                            value={customDecorPrice}
                            onChange={(e) =>
                              setCustomDecorPrice(Math.max(0, Number(e.target.value) || 0))
                            }
                            className={`${inputCls} tabular-nums`}
                          />
                        </div>
                      )}

                      {selectedDecorPkg?.description && (
                        <p className={`text-[11px] leading-relaxed ${isAdmin ? 'text-[#595959]' : 'text-stone-600'}`}>
                          {selectedDecorPkg.description}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Makeup Panel */}
                  {effectiveMakeupSelected && (
                    <div className={`${cardCls} space-y-3`}>
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/5">
                        <h4 className={sectionHeadingCls}>
                          <span>Rincian {makeupCategoryObj?.name || 'Makeup'}</span>
                        </h4>
                        <span className={`text-xs font-semibold tabular-nums ${isAdmin ? 'text-[#1677FF]' : 'text-stone-900'}`}>
                          {formatRupiah(makeupBasePrice)}
                        </span>
                      </div>

                      <div>
                        <label className={labelCls}>Paket {makeupCategoryObj?.name || 'Makeup'}</label>
                        <select
                          value={selectedMakeupPkgId}
                          onChange={(e) => setSelectedMakeupPkgId(e.target.value)}
                          className={inputCls}
                        >
                          {makeupPackages.map((pkg) => (
                            <option key={pkg.id} value={pkg.id}>
                              {pkg.name} — {formatRupiah(pkg.price)}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedMakeupPkg && (
                        <div className="space-y-1">
                          {selectedMakeupPkg.description && (
                            <p className={`text-[11px] leading-relaxed ${isAdmin ? 'text-[#595959]' : 'text-stone-600'}`}>
                              {selectedMakeupPkg.description}
                            </p>
                          )}
                          <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                            <span>Durasi: {selectedMakeupPkg.durationHours} Jam</span>
                            <span aria-hidden="true">·</span>
                            <span>DP Min: {formatRupiah(selectedMakeupPkg.downPaymentMin)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* General / Blank-Category Clean Package Selector */
                <div className={`${cardCls} space-y-3`}>
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/5">
                    <h4 className={sectionHeadingCls}>
                      <Sparkles className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
                      <span>
                        {summaryCategoryLabel
                          ? `Paket ${summaryCategoryLabel}`
                          : 'Pilihan Paket Layanan'}
                      </span>
                    </h4>
                    <span className={`text-xs font-semibold tabular-nums ${isAdmin ? 'text-[#1677FF]' : 'text-stone-900'}`}>
                      {formatRupiah(makeupBasePrice)}
                    </span>
                  </div>

                  <div>
                    <label className={labelCls}>Pilih Paket *</label>
                    <select
                      value={selectedGeneralPkgId}
                      onChange={(e) => setSelectedGeneralPkgId(e.target.value)}
                      className={inputCls}
                    >
                      {generalFilteredPackages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>
                          {pkg.name} — {formatRupiah(pkg.price)}
                        </option>
                      ))}
                      <option value="custom">Layanan Kustom (Input manual)</option>
                    </select>
                  </div>

                  {selectedGeneralPkgId === 'custom' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelCls}>Nama Layanan *</label>
                        <input
                          type="text"
                          required
                          placeholder="Contoh: Paket Acara Spesial"
                          value={customServiceName}
                          onChange={(e) => setCustomServiceName(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Harga Layanan (Rupiah)</label>
                        <input
                          type="number"
                          min={0}
                          step={50000}
                          value={customServicePrice}
                          onChange={(e) =>
                            setCustomServicePrice(Math.max(0, Number(e.target.value) || 0))
                          }
                          className={`${inputCls} tabular-nums`}
                        />
                      </div>
                    </div>
                  )}

                  {selectedGeneralPkg && (
                    <div className="space-y-1">
                      {selectedGeneralPkg.description && (
                        <p className={`text-[11px] leading-relaxed ${isAdmin ? 'text-[#595959]' : 'text-stone-600'}`}>
                          {selectedGeneralPkg.description}
                        </p>
                      )}
                      <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                        <span>Durasi: {selectedGeneralPkg.durationHours} Jam</span>
                        <span aria-hidden="true">·</span>
                        <span>DP Min: {formatRupiah(selectedGeneralPkg.downPaymentMin)}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Optional Add-on Counter */}
              <div
                className={`px-4 py-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isAdmin ? 'bg-white border-[#E6EBF1]' : 'bg-white border-stone-200'
                }`}
              >
                <div className="min-w-0">
                  <span className={`font-semibold block ${isAdmin ? 'text-[#262626]' : 'text-stone-800'}`}>
                    {hasMakeupCategory ? 'Rias Tambahan (Keluarga / Bridesmaid)' : 'Layanan Tambahan (Opsional)'}
                  </span>
                  <span className={`text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                    +{formatRupiah(EXTRA_MAKEUP_FEE_PER_PERSON)} per orang
                    {additionalMakeupCount > 0 && (
                      <strong className={`ml-1.5 tabular-nums ${isAdmin ? 'text-[#1677FF]' : 'text-stone-900'}`}>
                        (+{formatRupiah(extraMakeupTotal)})
                      </strong>
                    )}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setAdditionalMakeupCount((c) => Math.max(0, c - 1))}
                    disabled={additionalMakeupCount <= 0}
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors disabled:opacity-40 ${
                      isAdmin
                        ? 'bg-[#FAFAFA] border-[#E6EBF1] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                        : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                    aria-label="Kurangi jumlah tambahan"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={additionalMakeupCount}
                    onChange={(e) =>
                      setAdditionalMakeupCount(Math.max(0, parseInt(e.target.value, 10) || 0))
                    }
                    className={`w-12 h-8 text-center font-semibold tabular-nums rounded-lg border text-xs focus:outline-none ${
                      isAdmin
                        ? 'border-[#E6EBF1] text-[#262626] focus:border-[#1677FF]'
                        : 'border-stone-200 text-stone-900 focus:border-stone-400'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setAdditionalMakeupCount((c) => Math.min(30, c + 1))}
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                      isAdmin
                        ? 'bg-[#FAFAFA] border-[#E6EBF1] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                        : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                    aria-label="Tambah jumlah tambahan"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Schedule Section */}
              <section className="space-y-2.5">
                <h4 className={sectionHeadingCls}>
                  <Calendar className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
                  <span>Jadwal Pelaksanaan Acara</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls}>Tanggal Acara *</label>
                    <input
                      type="date"
                      min={new Date().toISOString().split('T')[0]}
                      required
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Jam Akad / Mulai (WIB) *</label>
                    <input
                      type="time"
                      required
                      value={akadTime}
                      onChange={(e) => setAkadTime(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Jam Tim Tiba (WIB) *</label>
                    <input
                      type="time"
                      required
                      value={eventTime}
                      onChange={(e) => setEventTime(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>

                {isDateBlocked && (
                  <p className="text-[11px] px-3 py-2 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] font-medium">
                    Tanggal ini sedang diblokir di jadwal studio.
                  </p>
                )}
                {!isDateBlocked && isDateFullyBooked && (
                  <p className="text-[11px] px-3 py-2 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] font-medium">
                    Slot pada tanggal ini sudah penuh ({confirmedBookingsOnDate.length} jadwal terkonfirmasi).
                  </p>
                )}
                {!isDateBlocked && confirmedBookingsOnDate.length === 1 && (
                  <p className="text-[11px] px-3 py-2 rounded-lg bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] font-medium">
                    Sudah ada 1 jadwal terkonfirmasi ({confirmedBookingsOnDate[0].eventTime} WIB) · Tersisa 1 slot.
                  </p>
                )}
              </section>

              {/* Coupon & Price Summary Card */}
              <div
                className={`p-4 rounded-xl border space-y-3 ${
                  isAdmin ? 'bg-[#F0F7FF]/60 border-[#BAE0FF]' : 'bg-[#FAF8F5] border-stone-200'
                }`}
              >
                {/* Coupon Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold inline-flex items-center gap-1 ${isAdmin ? 'text-[#595959]' : 'text-stone-700'}`}>
                      <Tag className={`w-3 h-3 ${isAdmin ? 'text-[#1677FF]' : 'text-amber-700'}`} />
                      <span>Kode Kupon / Promo (Opsional)</span>
                    </span>
                    {activePromos.filter((p) => p.type === 'coupon' && p.isActive).length > 0 && !appliedCouponCode && (
                      <span className={`text-[10px] font-medium ${isAdmin ? 'text-[#1677FF]' : 'text-amber-800'}`}>
                        {activePromos.filter((p) => p.type === 'coupon' && p.isActive).length} kupon aktif
                      </span>
                    )}
                  </div>

                  {appliedCouponCode ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-[#F6FFED] border border-[#B7EB8F] rounded-lg text-[11px]">
                      <span className="text-[#389E0D] font-medium">
                        Kupon <strong className="font-mono">{appliedCouponCode}</strong> diterapkan · Hemat {formatRupiah(discountAmount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCouponCode('');
                          setCouponCodeInput('');
                          setCouponFeedback({ type: null, message: '' });
                        }}
                        className="text-[#CF1322] hover:underline font-semibold"
                      >
                        Hapus
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Masukkan kode kupon..."
                        value={couponCodeInput}
                        onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                        className={`flex-1 h-9 px-3 font-mono uppercase bg-white border rounded-lg text-xs focus:outline-none ${
                          isAdmin
                            ? 'border-[#BAE0FF] text-[#262626] focus:border-[#1677FF]'
                            : 'border-stone-200 text-stone-900 focus:border-stone-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const code = couponCodeInput.trim().toUpperCase();
                          if (!code) return;
                          const res = calculatePromoDiscount({
                            subtotal: grossTotalPrice,
                            category: bookingCategory,
                            packageId: useStructuredDecorMakeup
                              ? selectedMakeupPkg?.id || selectedDecorPkg?.id
                              : selectedGeneralPkg?.id,
                            couponCode: code,
                            promotions: activePromos,
                          });
                          if (res.isValid) {
                            setAppliedCouponCode(code);
                            setCouponFeedback({ type: 'success', message: res.message || 'Kupon aktif' });
                          } else {
                            setCouponFeedback({ type: 'error', message: res.message || 'Kupon tidak valid' });
                          }
                        }}
                        className={`h-9 px-4 text-xs font-semibold rounded-lg shrink-0 transition-colors ${primaryBtnCls}`}
                      >
                        Pakai
                      </button>
                    </div>
                  )}

                  {couponFeedback.message && !appliedCouponCode && (
                    <p className={`text-[11px] ${couponFeedback.type === 'success' ? 'text-[#389E0D]' : 'text-[#CF1322]'}`}>
                      {couponFeedback.message}
                    </p>
                  )}
                </div>

                {/* Price Breakdown */}
                <div className={`pt-3 border-t space-y-1.5 ${isAdmin ? 'border-[#BAE0FF]/70' : 'border-stone-200'}`}>
                  {useStructuredDecorMakeup && bookingCategory === 'both' && (
                    <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${isAdmin ? 'text-[#595959]' : 'text-stone-600'}`}>
                      <span>{decorCategoryObj?.name || 'Decor'}: <strong className="tabular-nums">{formatRupiah(decorPrice)}</strong></span>
                      <span>{makeupCategoryObj?.name || 'Makeup'}: <strong className="tabular-nums">{formatRupiah(totalMakeupPrice)}</strong></span>
                    </div>
                  )}
                  {discountAmount > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-[#389E0D]">
                      <span>Potongan Diskon</span>
                      <span className="font-semibold tabular-nums">-{formatRupiah(discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex items-end justify-between gap-3 pt-1">
                    <div>
                      <span className={`text-[11px] block ${isAdmin ? 'text-[#595959]' : 'text-stone-500'}`}>
                        Total Biaya{summaryCategoryLabel ? ` (${summaryCategoryLabel})` : ''}
                      </span>
                      <p className={`financial-amount text-xl font-bold tabular-nums leading-tight ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
                        {formatRupiah(totalPrice)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className={`text-[11px] block ${isAdmin ? 'text-[#595959]' : 'text-stone-500'}`}>
                        DP Minimal ({profile.dpPercentage}%)
                      </span>
                      <p className={`font-semibold text-sm tabular-nums ${isAdmin ? 'text-[#1677FF]' : 'text-stone-800'}`}>
                        {formatRupiah(downPayment)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {submitError && (
                <div className="p-3 bg-[#FFF1F0] border border-[#FFA39E] rounded-xl text-[#CF1322] text-xs font-medium">
                  {submitError}
                </div>
              )}
            </form>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <form id="booking-step-2-form" onSubmit={handleConfirmBooking} className="space-y-5">
              {/* Group 1: Identity */}
              <section className="space-y-3">
                <h4 className={sectionHeadingCls}>
                  <User className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
                  <span>Identitas Pemesan &amp; Keluarga</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Nama Lengkap Calon Pengantin *</label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Nadia Salsabila"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Nama Calon Pasangan</label>
                    <input
                      type="text"
                      placeholder="Contoh: Dimas Pratama"
                      value={partnerName}
                      onChange={(e) => setPartnerName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Nama Orang Tua / Wali (Opsional)</label>
                    <input
                      type="text"
                      placeholder="Contoh: Bapak Hendra & Ibu Ratna"
                      value={parentsName}
                      onChange={(e) => setParentsName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              </section>

              {/* Group 2: Contact */}
              <section className={`pt-4 border-t space-y-3 ${isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'}`}>
                <h4 className={sectionHeadingCls}>
                  <MessageCircle className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
                  <span>Kontak &amp; Media Sosial</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Nomor WhatsApp Aktif *</label>
                    <input
                      type="tel"
                      required
                      placeholder="Contoh: 081234567890"
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Akun Media Sosial (Opsional)</label>
                    <input
                      type="text"
                      placeholder="Contoh: @nadia.salsabila"
                      value={socialMediaHandle}
                      onChange={(e) => setSocialMediaHandle(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Alamat Email (Opsional)</label>
                    <input
                      type="email"
                      placeholder="nadia@example.com"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              </section>

              {/* Group 3: Location & Notes */}
              <section className={`pt-4 border-t space-y-3 ${isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h4 className={sectionHeadingCls}>
                    <MapPin className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
                    <span>Lokasi Acara &amp; Catatan</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowWilayahHelper((v) => !v)}
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                      isAdmin ? 'text-[#1677FF] hover:text-[#0958D9]' : 'text-amber-800 hover:text-amber-950'
                    }`}
                  >
                    <Navigation className="w-3 h-3" />
                    <span>{showWilayahHelper ? 'Tutup Wilayah' : 'Pilih Wilayah Indonesia'}</span>
                  </button>
                </div>

                {showWilayahHelper && (
                  <WilayahSelector
                    onSelect={(result) => {
                      const parts = [
                        result.village ? `Kel. ${result.village}` : null,
                        result.district ? `Kec. ${result.district}` : null,
                        result.city,
                        result.province,
                      ].filter(Boolean);
                      const locText = parts.join(', ');
                      if (locText) {
                        setEventLocation((prev) => (!prev ? locText : `${prev}, ${locText}`));
                      }
                    }}
                  />
                )}

                <div>
                  <label className={labelCls}>Alamat Lengkap Lokasi Acara *</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Contoh: Gedung Graha Mekar, Jl. Melati No. 12, Jakarta Selatan"
                    value={eventLocation}
                    onChange={(e) => setEventLocation(e.target.value)}
                    className={`${inputCls} h-auto py-2.5 resize-none`}
                  />
                </div>

                <div>
                  <label className={labelCls}>Catatan / Permintaan Khusus (Opsional)</label>
                  <input
                    type="text"
                    placeholder="Contoh: Nuansa warna pastel, jadwal fitting, dll."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </section>

              <div
                className={`p-3 rounded-xl border text-[11px] flex items-start gap-2 ${
                  isAdmin
                    ? 'bg-[#E6F4FF]/50 border-[#91CAFF] text-[#0958D9]'
                    : 'bg-stone-50 border-stone-200/80 text-stone-600'
                }`}
              >
                <ShieldCheck className={`w-4 h-4 shrink-0 mt-0.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
                <span className="leading-relaxed">
                  Dengan melanjutkan, Anda menyetujui ketentuan pembayaran DP {profile.dpPercentage}% untuk mengunci jadwal dan pelunasan sisa biaya maksimal H-3 sebelum acara.
                </span>
              </div>

              {submitError && (
                <div className="p-3 bg-[#FFF1F0] border border-[#FFA39E] rounded-xl text-[#CF1322] text-xs font-medium">
                  {submitError}
                </div>
              )}
            </form>
          )}

          {/* STEP 3: Receipt / Confirmation */}
          {step === 3 && createdBooking && (
            <div className="space-y-4">
              <div className="text-center py-2">
                <div className="w-12 h-12 bg-[#F6FFED] border border-[#B7EB8F] text-[#52C41A] rounded-full flex items-center justify-center mx-auto mb-3">
                  <CheckCircle className="w-6 h-6" />
                </div>
                <h4 className={`text-lg font-semibold ${isAdmin ? 'font-sans text-[#262626]' : 'font-serif text-xl font-normal text-stone-900'}`}>
                  Pesanan Reservasi Berhasil Dicatat
                </h4>
                <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-2 text-[11px]">
                  <span className={`px-2.5 py-1 rounded-md font-mono font-semibold border ${isAdmin ? 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]' : 'bg-stone-100 text-stone-800 border-stone-200'}`}>
                    SO: {createdBooking.soCode || createdBooking.bookingCode}
                  </span>
                  {createdBooking.clientCode && (
                    <span className={`px-2.5 py-1 rounded-md font-mono font-medium border ${isAdmin ? 'bg-[#FAFAFA] text-[#595959] border-[#E6EBF1]' : 'bg-stone-50 text-stone-600 border-stone-200'}`}>
                      Client: {createdBooking.clientCode}
                    </span>
                  )}
                </div>
              </div>

              <div className={`${cardCls} divide-y ${isAdmin ? 'divide-[#F0F0F0]' : 'divide-stone-200/70'} space-y-0`}>
                {createdCategoryLabel && (
                  <div className="py-2 first:pt-0 flex justify-between gap-3">
                    <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Kategori Layanan</span>
                    <span className={`font-semibold text-right ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
                      {createdCategoryLabel}
                    </span>
                  </div>
                )}
                <div className="py-2 first:pt-0 flex justify-between gap-3">
                  <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Paket Layanan</span>
                  <span className={`font-semibold text-right ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
                    {createdBooking.serviceName}
                  </span>
                </div>
                {createdBooking.decorEventType && (
                  <div className="py-2 flex justify-between gap-3">
                    <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Detail Dekorasi</span>
                    <span className="font-medium text-right">
                      {createdBooking.decorEventType}
                      {createdBooking.decorWidthMeters ? ` · ${createdBooking.decorWidthMeters} meter` : ''}
                    </span>
                  </div>
                )}
                <div className="py-2 flex justify-between gap-3">
                  <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Nama Pemesan</span>
                  <span className={`font-medium text-right ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
                    {createdBooking.clientName}
                    {createdBooking.partnerName ? ` & ${createdBooking.partnerName}` : ''}
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Tanggal &amp; Jam</span>
                  <span className="text-right">
                    {formatIndonesianDate(createdBooking.eventDate)}
                    <span className={`block text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                      Mulai {createdBooking.akadTime || '-'} WIB · Tim tiba {createdBooking.eventTime} WIB
                    </span>
                  </span>
                </div>
                {(createdBooking.additionalMakeupCount || 0) > 0 && (
                  <div className="py-2 flex justify-between gap-3">
                    <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Layanan Tambahan</span>
                    <span className="font-medium">{createdBooking.additionalMakeupCount} orang</span>
                  </div>
                )}
                <div className="py-2 flex justify-between gap-3">
                  <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Lokasi Acara</span>
                  <span className="text-right max-w-xs">{createdBooking.eventLocation}</span>
                </div>
                <div className="pt-3 pb-0 flex justify-between items-center gap-3">
                  <span className={`font-semibold ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
                    Total Biaya Reservasi
                  </span>
                  <span className={`financial-amount text-base font-bold tabular-nums ${isAdmin ? 'text-[#1677FF]' : 'text-stone-900'}`}>
                    {formatRupiah(createdBooking.totalPrice)}
                  </span>
                </div>
              </div>

              {fonnteStatusMessage && (
                <div className="p-3 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl text-[#389E0D] text-[11px] leading-relaxed">
                  {fonnteStatusMessage}
                </div>
              )}

              <a
                href={createDirectWhatsAppUrl(
                  profile.whatsappNumber,
                  generateBookingConfirmationMessage(createdBooking, profile)
                )}
                target="_blank"
                rel="noreferrer"
                className="w-full h-11 px-4 bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg font-semibold text-xs text-center flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Kirim Rincian ke WhatsApp Studio</span>
              </a>
            </div>
          )}
        </div>

        {/* Uniform Sticky Footer */}
        <div
          className={`px-6 py-3.5 border-t shrink-0 flex items-center justify-between gap-2 ${
            isAdmin ? 'bg-[#FAFAFA] border-[#F0F0F0]' : 'bg-[#FAF8F5] border-stone-100'
          }`}
        >
          {step === 1 && (
            <>
              <button
                type="button"
                onClick={handleResetAndClose}
                className={`h-10 px-4 rounded-lg text-xs font-medium transition-colors ${secondaryBtnCls}`}
              >
                Batal
              </button>
              <button
                type="submit"
                form="booking-step-1-form"
                disabled={isDateBlocked || isDateFullyBooked}
                className={`h-10 px-5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${primaryBtnCls}`}
              >
                <span>Lanjut ke Data Pemesan</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSubmitError('');
                  setStep(1);
                }}
                className={`h-10 px-4 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${secondaryBtnCls}`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali</span>
              </button>
              <button
                type="submit"
                form="booking-step-2-form"
                disabled={isSubmitting}
                className={`h-10 px-5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${primaryBtnCls}`}
              >
                <span>{isSubmitting ? 'Menyimpan...' : 'Simpan & Konfirmasi Reservasi'}</span>
                {!isSubmitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </>
          )}

          {step === 3 && (
            <button
              type="button"
              onClick={handleResetAndClose}
              className={`w-full h-10 rounded-lg text-xs font-medium transition-colors ${secondaryBtnCls}`}
            >
              Tutup Jendela Ini
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
