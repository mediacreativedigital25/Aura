import React, { useState, useEffect, useMemo } from 'react';
import {
  ServicePackage,
  Booking,
  BookingCategory,
  MUAProfile,
  ScheduleBlock,
  IntegrationSettings,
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
  getBookingCategoryLabel,
  getPackageDivision,
} from '../lib/bookingCategories';
import { generateNextDocumentCode, resolveClientCode } from '../lib/documentCodes';
import { store, calculatePromoDiscount, BookedSlotSummary } from '../lib/store';
import { Promotion, ServiceCategoryItem, EventTypeItem } from '../types/mua';
import {
  X,
  CheckCircle,
  MessageCircle,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Layers,
  Navigation,
  Tag,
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
  onBookingCreated: (booking: Booking) => void;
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
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const activeServiceCategories = (
    serviceCategories && serviceCategories.length > 0
      ? serviceCategories
      : store.getServiceCategories()
  ).filter((c) => c.isActive);
  const activeEventTypes = (
    eventTypes && eventTypes.length > 0 ? eventTypes : store.getEventTypes()
  ).filter((e) => e.isActive);

  const makeupCategoryLabel =
    activeServiceCategories.find((c) => c.id === 'makeup')?.name || 'Tata Rias / Makeup';
  const decorCategoryLabel =
    activeServiceCategories.find((c) => c.id === 'decor')?.name || 'Dekorasi Pelaminan';

  const makeupPackages = packages.filter(
    (p) => (p.serviceDivision || getPackageDivision(p)) !== 'decor'
  );
  const decorPackages = packages.filter(
    (p) => (p.serviceDivision || getPackageDivision(p)) === 'decor'
  );

  // 2-Category Selection: Decor & Makeup
  const [includeDecor, setIncludeDecor] = useState<boolean>(true);
  const [includeMakeup, setIncludeMakeup] = useState<boolean>(true);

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
    setAdditionalMakeupCount(0);
    setNotes('');
    setCreatedBooking(null);
    setFonnteStatusMessage('');
    setCouponCodeInput('');
    setAppliedCouponCode('');
    setCouponFeedback({ type: null, message: '' });
    setEventDate(preSelectedDate || new Date().toISOString().split('T')[0]);
    setAkadTime('08:00');
    setEventTime('06:00');

    const defaultEventName = activeEventTypes[0]?.name || 'Wedding';

    if (preSelectedPackage) {
      const div = preSelectedPackage.serviceDivision || getPackageDivision(preSelectedPackage);
      if (div === 'decor') {
        setIncludeDecor(true);
        setIncludeMakeup(false);
        setSelectedDecorPkgId(preSelectedPackage.id);
        setSelectedMakeupPkgId(currentMakeupPkgs[0]?.id || '');
        const matchedEvent = activeEventTypes.find(
          (ev) => ev.id === preSelectedPackage.category
        );
        setDecorEventPreset(matchedEvent?.name || defaultEventName);
        if (preSelectedPackage.category === 'engagement') {
          setDecorWidthMeters('4');
        } else if (preSelectedPackage.category === 'event') {
          setDecorWidthMeters('3');
        } else {
          setDecorWidthMeters('6');
        }
      } else {
        setIncludeDecor(false);
        setIncludeMakeup(true);
        setSelectedMakeupPkgId(preSelectedPackage.id);
        setSelectedDecorPkgId(currentDecorPkgs[0]?.id || 'custom');
      }
    } else {
      setIncludeDecor(true);
      setIncludeMakeup(true);
      setDecorEventPreset(defaultEventName);
      setDecorCustomEventType('');
      setDecorWidthMeters('6');
      setSelectedDecorPkgId(currentDecorPkgs[0]?.id || 'custom');
      setSelectedMakeupPkgId(currentMakeupPkgs[0]?.id || packages[0]?.id || '');
    }
  }, [isOpen, preSelectedPackage, preSelectedDate, packages]);

  const bookingCategory: BookingCategory =
    includeDecor && includeMakeup ? 'both' : includeDecor ? 'decor' : 'makeup';

  const selectedDecorPkg =
    selectedDecorPkgId !== 'custom'
      ? decorPackages.find((p) => p.id === selectedDecorPkgId) || decorPackages[0]
      : undefined;
  const selectedMakeupPkg =
    makeupPackages.find((p) => p.id === selectedMakeupPkgId) ||
    makeupPackages[0] ||
    packages[0];

  const decorPrice = includeDecor
    ? selectedDecorPkg
      ? selectedDecorPkg.price
      : Math.max(0, customDecorPrice)
    : 0;

  const makeupBasePrice = includeMakeup ? selectedMakeupPkg?.price || 0 : 0;
  const extraMakeupTotal = additionalMakeupCount * EXTRA_MAKEUP_FEE_PER_PERSON;
  const totalMakeupPrice = makeupBasePrice + extraMakeupTotal;
  const grossTotalPrice = decorPrice + totalMakeupPrice;

  const activePromos = promotions || [];
  const promoResult = useMemo(() => {
    return calculatePromoDiscount({
      subtotal: grossTotalPrice,
      category: bookingCategory,
      packageId: selectedMakeupPkg?.id || selectedDecorPkg?.id,
      couponCode: appliedCouponCode || undefined,
      promotions: activePromos,
    });
  }, [grossTotalPrice, bookingCategory, selectedMakeupPkg?.id, selectedDecorPkg?.id, appliedCouponCode, activePromos]);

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
    includeDecor && !Number.isNaN(parsedDecorWidth) && parsedDecorWidth > 0
      ? parsedDecorWidth
      : undefined;

  const handleCategoryPreset = (cat: BookingCategory) => {
    if (cat === 'decor') {
      setIncludeDecor(true);
      setIncludeMakeup(false);
    } else if (cat === 'makeup') {
      setIncludeDecor(false);
      setIncludeMakeup(true);
    } else {
      setIncludeDecor(true);
      setIncludeMakeup(true);
    }
  };

  const handleToggleDecor = () => {
    if (includeDecor && !includeMakeup) return; // keep at least 1 selected
    setIncludeDecor((prev) => !prev);
  };

  const handleToggleMakeup = () => {
    if (includeMakeup && !includeDecor) return; // keep at least 1 selected
    setIncludeMakeup((prev) => !prev);
  };

  // Check if date is blocked or already has confirmed schedules from Penjualan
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
    if (isDateBlocked) {
      alert('Maaf, tanggal yang Anda pilih sedang diblokir / libur di studio kami.');
      return;
    }
    if (isDateFullyBooked) {
      alert('Maaf, kuota jadwal terkonfirmasi pada tanggal tersebut sudah penuh.');
      return;
    }
    if (includeDecor && (!validDecorWidth || validDecorWidth <= 0)) {
      alert('Mohon isi lebar dekorasi dalam meter.');
      return;
    }
    setStep(2);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientPhone.trim() || !eventLocation.trim()) {
      alert('Mohon lengkapi nama, nomor HP aktif, dan alamat lokasi acara.');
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

    const decorNameLabel = includeDecor
      ? selectedDecorPkg?.name ||
        `Dekorasi ${resolvedDecorEventType}${validDecorWidth ? ` (${validDecorWidth}m)` : ''}`
      : undefined;

    const primaryServiceId =
      includeMakeup && selectedMakeupPkg
        ? selectedMakeupPkg.id
        : selectedDecorPkg?.id || 'pkg-custom-decor';

    const combinedServiceName =
      bookingCategory === 'both'
        ? `${decorNameLabel} + ${selectedMakeupPkg?.name || 'Paket Makeup'}`
        : bookingCategory === 'decor'
        ? decorNameLabel || 'Paket Dekorasi'
        : selectedMakeupPkg?.name || 'Paket Makeup';

    const normalizedSosmed = socialMediaHandle.trim()
      ? socialMediaHandle.trim()
      : undefined;

    const newBooking: Booking = {
      id: `booking-${Date.now()}`,
      bookingCode,
      clientCode,
      soCode,
      bookingCategory,
      decorEventType: includeDecor ? resolvedDecorEventType : undefined,
      decorWidthMeters: validDecorWidth,
      partnerName: partnerName.trim() || undefined,
      parentsName: parentsName.trim() || undefined,
      akadTime: akadTime || undefined,
      additionalMakeupCount,
      socialMediaHandle: normalizedSosmed,
      decorPackageId: includeDecor ? selectedDecorPkg?.id || 'custom' : undefined,
      decorPackageName: decorNameLabel,
      decorPrice: includeDecor ? decorPrice : 0,
      makeupPrice: includeMakeup ? makeupBasePrice : 0,
      clientName: clientName.trim(),
      clientPhone: normalizedPhone,
      clientEmail: clientEmail.trim() || undefined,
      serviceId: primaryServiceId,
      serviceName: combinedServiceName,
      eventDate,
      eventTime,
      eventLocation: eventLocation.trim(),
      guestCount: (includeMakeup ? 1 : 0) + additionalMakeupCount || 1,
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

    const staffAuthToken =
      typeof window !== 'undefined' ? localStorage.getItem('aura_auth_token') : null;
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
          'Notifikasi pesanan dibuat berhasil dikirim ke nomor WhatsApp via Fonnte Gateway Server!'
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
          'Jadwal berhasil dicatat di sistem! Anda dapat mengirim konfirmasi cepat via tombol WhatsApp langsung di bawah.'
        );
      }
    } else if (settings.autoSendConfirmation && orderCreatedTpl.enabled) {
      setFonnteStatusMessage(
        'Jadwal Anda berhasil dicatat di server! Jika gateway WhatsApp studio aktif, konfirmasi otomatis akan dikirim ke WhatsApp Anda, atau klik tombol di bawah.'
      );
    } else {
      setFonnteStatusMessage(
        'Jadwal Anda berhasil dicatat di sistem! Silakan klik tombol di bawah untuk meneruskan formulir ke WhatsApp Studio.'
      );
    }

    onBookingCreated(newBooking);
    if (promoResult.appliedPromo) {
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

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="relative bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-7 shadow-2xl border border-stone-200 overflow-hidden my-6 max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-stone-100 shrink-0 gap-3">
          <div>
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
              FORMULIR RESERVASI DEKORASI &amp; TATA RIAS · Tahap {step} dari 3
            </span>
            <h3 className="font-serif text-xl sm:text-2xl text-stone-900 font-normal mt-0.5">
              {step === 1
                ? 'Pilihan Kategori Layanan, Dekorasi & Jadwal Acara'
                : step === 2
                ? 'Data Lengkap Calon Pengantin, Keluarga & Lokasi Acara'
                : 'Reservasi Berhasil Dikonfirmasi'}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors shrink-0"
            aria-label="Tutup Formulir"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto pr-0.5 flex-1">
          {/* STEP 1: Category, Decor & Makeup Selection + Date/Akad Time */}
          {step === 1 && (
            <form onSubmit={handleNextToDetails} className="mt-5 space-y-5 text-xs">
              {/* 2 Category Selector: Decor & Makeup */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="font-semibold text-stone-800 block">
                    Pilihan Kategori Layanan (Dekorasi, Tata Rias, atau Paket Lengkap) *
                  </label>
                  <div className="inline-flex items-center p-1 bg-stone-100 rounded-lg gap-1 self-start sm:self-auto">
                    {(
                      [
                        { id: 'decor', label: 'Dekorasi' },
                        { id: 'makeup', label: 'Tata Rias' },
                        { id: 'both', label: 'Dekorasi & Tata Rias' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleCategoryPreset(item.id)}
                        className={`min-h-[34px] px-3 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                          bookingCategory === item.id
                            ? 'bg-stone-900 text-white shadow-xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleToggleDecor}
                    className={`min-h-[52px] p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                      includeDecor
                        ? 'border-stone-900 bg-[#FAF8F5] ring-1 ring-stone-900/10'
                        : 'border-stone-200 bg-white hover:border-stone-300'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        includeDecor
                          ? 'bg-stone-900 text-amber-200'
                          : 'bg-stone-100 text-stone-400'
                      }`}
                    >
                      <Layers className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-semibold text-stone-900 block">
                        Layanan Dekorasi
                      </span>
                      <span className="text-[11px] text-stone-500 block truncate">
                        {includeDecor ? 'Terpilih · Pelaminan & Latar Belakang' : 'Klik untuk menambahkan'}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleMakeup}
                    className={`min-h-[52px] p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                      includeMakeup
                        ? 'border-stone-900 bg-[#FAF8F5] ring-1 ring-stone-900/10'
                        : 'border-stone-200 bg-white hover:border-stone-300'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        includeMakeup
                          ? 'bg-stone-900 text-amber-200'
                          : 'bg-stone-100 text-stone-400'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-semibold text-stone-900 block">
                        Layanan Tata Rias
                      </span>
                      <span className="text-[11px] text-stone-500 block truncate">
                        {includeMakeup ? 'Terpilih · Rias Pengantin & Acara' : 'Klik untuk menambahkan'}
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* DECOR SECTION */}
              {includeDecor && (
                <div className="p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/90 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-stone-900 uppercase tracking-wider text-[11px]">
                      Rincian Layanan Dekorasi
                    </h4>
                    <span className="text-[11px] font-semibold text-stone-700 tabular-nums">
                      {formatRupiah(decorPrice)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Jenis Acara ({decorCategoryLabel}) *
                      </label>
                      <div className="flex flex-wrap gap-1.5 mb-2">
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
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                              decorEventPreset === opt.id
                                ? 'bg-stone-900 text-white border-stone-900'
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
                          placeholder="Tuliskan jenis acara dekorasi secara lengkap..."
                          value={decorCustomEventType}
                          onChange={(e) => setDecorCustomEventType(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 bg-white border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Lebar Area Dekorasi Pelaminan (Meter) *
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          required
                          min="1"
                          max="50"
                          step="0.5"
                          placeholder="Contoh: 6"
                          value={decorWidthMeters}
                          onChange={(e) => setDecorWidthMeters(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 bg-white border border-stone-200 rounded-lg text-stone-900 font-semibold tabular-nums focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                        <span className="px-3 py-2.5 bg-white border border-stone-200 rounded-lg text-stone-600 font-medium shrink-0">
                          meter
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      Pilihan Paket Dekorasi
                    </label>
                    <select
                      value={selectedDecorPkgId}
                      onChange={(e) => setSelectedDecorPkgId(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-stone-200 rounded-lg text-stone-900 text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-stone-400"
                    >
                      {decorPackages.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>
                          {pkg.name} — {formatRupiah(pkg.price)}
                        </option>
                      ))}
                      <option value="custom">
                        Dekorasi Kustom (Penyesuaian Anggaran Mandiri)
                      </option>
                    </select>
                  </div>

                  {selectedDecorPkgId === 'custom' && (
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Estimasi Biaya Dekorasi Kustom (Rupiah)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={100000}
                        value={customDecorPrice}
                        onChange={(e) =>
                          setCustomDecorPrice(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-full min-h-[44px] px-3 py-2 bg-white border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums"
                      />
                    </div>
                  )}

                  {selectedDecorPkg && (
                    <p className="text-[11px] text-stone-600 leading-relaxed">
                      {selectedDecorPkg.description}
                    </p>
                  )}
                </div>
              )}

              {/* MAKEUP SECTION */}
              {includeMakeup && (
                <div className="p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/90 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-stone-900 uppercase tracking-wider text-[11px]">
                      Rincian Layanan Tata Rias
                    </h4>
                    <span className="text-[11px] font-semibold text-stone-700 tabular-nums">
                      {formatRupiah(makeupBasePrice)}
                    </span>
                  </div>

                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      Pilihan Paket {makeupCategoryLabel}
                    </label>
                    <select
                      value={selectedMakeupPkgId}
                      onChange={(e) => setSelectedMakeupPkgId(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-stone-200 rounded-lg text-stone-900 text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-stone-400"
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
                      <p className="text-[11px] text-stone-600 leading-relaxed">
                        {selectedMakeupPkg.description}
                      </p>
                      <div className="flex items-center gap-3 text-[11px] text-stone-500">
                        <span>Estimasi Durasi Pengerjaan: {selectedMakeupPkg.durationHours} Jam</span>
                        <span aria-hidden="true">·</span>
                        <span>Uang Muka Minimal: {formatRupiah(selectedMakeupPkg.downPaymentMin)}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Layanan Rias Tambahan */}
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Layanan Rias Tambahan (Keluarga / Pagar Ayu) (+{formatRupiah(EXTRA_MAKEUP_FEE_PER_PERSON)} per orang)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={additionalMakeupCount}
                    onChange={(e) =>
                      setAdditionalMakeupCount(Math.max(0, parseInt(e.target.value, 10) || 0))
                    }
                    className="w-24 min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 text-center font-semibold tabular-nums focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                  <span className="text-[11px] text-stone-500">
                    {additionalMakeupCount > 0
                      ? `${additionalMakeupCount} orang (+${formatRupiah(extraMakeupTotal)})`
                      : 'Tidak ada tambahan riasan keluarga'}
                  </span>
                </div>
              </div>

              {/* Date, Jam Akad & Jam Mulai Tim */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Tanggal Pelaksanaan Acara *
                  </label>
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Waktu Akad Nikah / Pemberkatan (WIB) *
                  </label>
                  <input
                    type="time"
                    required
                    value={akadTime}
                    onChange={(e) => setAkadTime(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Waktu Kedatangan Tim di Lokasi (WIB) *
                  </label>
                  <input
                    type="time"
                    required
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>
              </div>

              {isDateBlocked && (
                <p className="text-[11px] text-rose-600 font-medium">
                  Tanggal ini sedang diblokir di jadwal studio.
                </p>
              )}
              {!isDateBlocked && isDateFullyBooked && (
                <p className="text-[11px] text-rose-600 font-medium">
                  Slot pada tanggal ini sudah penuh ({confirmedBookingsOnDate.length} jadwal terkonfirmasi).
                </p>
              )}
              {!isDateBlocked && confirmedBookingsOnDate.length === 1 && (
                <p className="text-[11px] text-amber-700 font-medium">
                  Sudah ada 1 jadwal terkonfirmasi ({confirmedBookingsOnDate[0].eventTime} WIB) · Tersisa 1 slot.
                </p>
              )}

              {/* Price Preview */}
              <div className="pt-3 border-t border-stone-200 space-y-2">
                {bookingCategory === 'both' && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-600">
                    <span>
                      Biaya Dekorasi: <strong className="text-stone-900 tabular-nums">{formatRupiah(decorPrice)}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Biaya Tata Rias: <strong className="text-stone-900 tabular-nums">{formatRupiah(totalMakeupPrice)}</strong>
                    </span>
                  </div>
                )}
                {/* Kupon & Promo Box */}
                <div className="pt-2 border-t border-stone-200/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-stone-700 flex items-center gap-1">
                      <Tag className="w-3 h-3 text-amber-700" />
                      <span>Kupon Diskon / Promo:</span>
                    </span>
                    {activePromos.filter(p => p.type === 'coupon' && p.isActive).length > 0 && !appliedCouponCode && (
                      <span className="text-[10px] text-amber-800">
                        {activePromos.filter(p => p.type === 'coupon' && p.isActive).length} kupon tersedia
                      </span>
                    )}
                  </div>

                  {appliedCouponCode ? (
                    <div className="flex items-center justify-between p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs">
                      <span className="text-emerald-800 font-medium">
                        Kupon <strong>{appliedCouponCode}</strong> aktif · Hemat {formatRupiah(discountAmount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCouponCode('');
                          setCouponCodeInput('');
                          setCouponFeedback({ type: null, message: '' });
                        }}
                        className="text-rose-600 hover:text-rose-800 font-medium text-[11px]"
                      >
                        Hapus
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Kode Kupon (cth: MAHARAJA2026)"
                          value={couponCodeInput}
                          onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                          className="flex-1 px-2.5 py-1.5 text-xs font-mono uppercase bg-white border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const code = couponCodeInput.trim().toUpperCase();
                            if (!code) return;
                            const res = calculatePromoDiscount({
                              subtotal: grossTotalPrice,
                              category: bookingCategory,
                              packageId: selectedMakeupPkg?.id || selectedDecorPkg?.id,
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
                          className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium rounded-lg shrink-0"
                        >
                          Pakai
                        </button>
                      </div>

                      {couponFeedback.message && (
                        <p className={`text-[11px] ${couponFeedback.type === 'success' ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {couponFeedback.message}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-stone-200/60">
                  <div>
                    <span className="text-stone-500">
                      Total Biaya {discountAmount > 0 ? `(Diskon -${formatRupiah(discountAmount)})` : `(${getBookingCategoryLabel(bookingCategory)})`}:
                    </span>
                    <p className="font-serif text-lg font-bold text-stone-900 tabular-nums">
                      {formatRupiah(totalPrice)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-stone-500">Uang Muka (Down Payment {profile.dpPercentage}%):</span>
                    <p className="font-semibold text-stone-800 tabular-nums">
                      {formatRupiah(downPayment)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={isDateBlocked || isDateFullyBooked}
                  className="min-h-[44px] px-5 py-2.5 bg-stone-900 text-white rounded-lg hover:bg-stone-800 disabled:bg-stone-300 font-medium transition-colors flex items-center gap-1.5"
                >
                  <span>Lanjutkan Pengisian Data Pemesan</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: Client, Partner, Parents, Address, Phone, Social Media */}
          {step === 2 && (
            <form onSubmit={handleConfirmBooking} className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Nama Lengkap Calon Pengantin *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Nadia Salsabila"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Nama Calon Pasangan
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Dimas Pratama"
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Nama Orang Tua / Wali Pengantin
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Bapak Hendra & Ibu Ratna"
                  value={parentsName}
                  onChange={(e) => setParentsName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Nomor Telepon / WhatsApp Aktif *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="Contoh: 081234567890"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Akun Media Sosial (Instagram / TikTok)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: @nadia.salsabila"
                    value={socialMediaHandle}
                    onChange={(e) => setSocialMediaHandle(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-stone-700">
                    Alamat Lengkap Lokasi Acara *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowWilayahHelper(!showWilayahHelper)}
                    className="text-xs text-amber-800 hover:text-amber-950 font-medium inline-flex items-center gap-1 transition-colors"
                  >
                    <Navigation className="w-3 h-3 text-amber-700" />
                    <span>{showWilayahHelper ? 'Tutup Pilihan Wilayah' : 'Pilih Wilayah Indonesia'}</span>
                  </button>
                </div>

                {showWilayahHelper && (
                  <div className="mb-3">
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
                          setEventLocation((prev) => {
                            if (!prev) return locText;
                            return `${prev}, ${locText}`;
                          });
                        }
                      }}
                    />
                  </div>
                )}

                <textarea
                  required
                  rows={2}
                  placeholder="Contoh: Gedung Graha Mekar, Jl. Melati No. 12, Jakarta Selatan"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                ></textarea>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Alamat Email (Opsional)
                  </label>
                  <input
                    type="email"
                    placeholder="nadia@example.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Catatan Khusus &amp; Permintaan Khusus (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Nuansa warna dekorasi pastel, riasan flawless natural..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>
              </div>

              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200/70 text-[11px] text-stone-600">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-stone-700 shrink-0 mt-0.5" />
                  <span>
                    Dengan melanjutkan, Anda menyetujui ketentuan pembayaran uang muka (down payment) {profile.dpPercentage}% untuk mengunci jadwal acara dan pelunasan sisa biaya selambat-lambatnya pada H-3 (tiga hari sebelum acara).
                  </span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="min-h-[44px] px-4 py-2 text-stone-600 hover:text-stone-900 font-medium"
                >
                  &larr; Kembali ke Tahap Sebelumnya
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[44px] px-5 py-2.5 bg-stone-900 text-white rounded-lg hover:bg-stone-800 disabled:bg-stone-400 font-medium transition-colors flex items-center gap-1.5"
                >
                  {isSubmitting ? (
                    <span>Menyimpan Pesanan...</span>
                  ) : (
                    <>
                      <span>Konfirmasi &amp; Kirimkan Formulir Reservasi</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Order Completed & Summary */}
          {step === 3 && createdBooking && (
            <div className="mt-5 space-y-4 text-xs">
              <div className="text-center py-2">
                <div className="w-12 h-12 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto mb-2">
                  <CheckCircle className="w-6 h-6" />
                </div>
                <h4 className="font-serif text-xl font-normal text-stone-900">
                  Pesanan Reservasi Baru ({getBookingCategoryLabel(createdBooking.bookingCategory || 'makeup')}) Berhasil Dicatat
                </h4>
                <p className="text-stone-500 text-xs mt-1">
                  Nomor Pesanan Penjualan (SO):{' '}
                  <span className="font-mono font-bold text-stone-800">
                    {createdBooking.soCode || createdBooking.bookingCode}
                  </span>
                  {createdBooking.clientCode && (
                    <>
                      <span className="mx-1.5 text-stone-300">·</span>
                      Nomor Identitas Klien:{' '}
                      <span className="font-mono font-semibold text-stone-700">
                        {createdBooking.clientCode}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="p-4 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2 text-stone-700">
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Kategori Layanan:</span>
                  <span className="font-semibold text-stone-900">
                    {getBookingCategoryLabel(createdBooking.bookingCategory || 'makeup')}
                  </span>
                </div>
                {createdBooking.decorEventType && (
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Layanan Dekorasi:</span>
                    <span className="font-medium text-stone-900">
                      {createdBooking.decorEventType}
                      {createdBooking.decorWidthMeters
                        ? ` · Lebar ${createdBooking.decorWidthMeters} meter`
                        : ''}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Nama Calon Pengantin &amp; Pasangan:</span>
                  <span className="font-medium text-stone-900 text-right">
                    {createdBooking.clientName}
                    {createdBooking.partnerName ? ` & ${createdBooking.partnerName}` : ''}
                  </span>
                </div>
                {createdBooking.parentsName && (
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Nama Orang Tua / Wali:</span>
                    <span className="text-right">{createdBooking.parentsName}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Hari dan Tanggal Acara:</span>
                  <span className="text-right">
                    {formatIndonesianDate(createdBooking.eventDate)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Waktu Akad &amp; Kedatangan Tim:</span>
                  <span className="text-right">
                    Akad {createdBooking.akadTime || '-'} WIB · Kedatangan Tim {createdBooking.eventTime} WIB
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Layanan Rias Tambahan:</span>
                  <span>{createdBooking.additionalMakeupCount || 0} orang</span>
                </div>
                {createdBooking.socialMediaHandle && (
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Akun Media Sosial:</span>
                    <span>{createdBooking.socialMediaHandle}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Alamat Lengkap Lokasi:</span>
                  <span className="text-right max-w-xs">{createdBooking.eventLocation}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-stone-200/60 font-semibold text-stone-900">
                  <span>Total Biaya Reservasi:</span>
                  <span className="tabular-nums">{formatRupiah(createdBooking.totalPrice)}</span>
                </div>
              </div>

              {fonnteStatusMessage && (
                <div className="p-3 bg-emerald-50/70 border border-emerald-200/60 rounded-xl text-emerald-800 text-[11px] leading-relaxed">
                  {fonnteStatusMessage}
                </div>
              )}

              <div className="pt-2 space-y-2.5">
                <a
                  href={createDirectWhatsAppUrl(
                    profile.whatsappNumber,
                    generateBookingConfirmationMessage(createdBooking, profile)
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-[44px] py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium text-xs sm:text-sm text-center flex items-center justify-center gap-2 shadow-xs transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Kirim Rincian ke WhatsApp Studio</span>
                </a>

                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="w-full min-h-[40px] py-2 text-center text-xs text-stone-500 hover:text-stone-800 font-medium"
                >
                  Tutup Jendela Ini
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
