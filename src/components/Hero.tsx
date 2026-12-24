import React, { useState } from 'react';
import { MUAProfile, ScheduleBlock, Booking, HomepageConfig } from '../types/mua';
import { BookedSlotSummary } from '../lib/store';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';
import { Calendar, ArrowRight, CheckCircle2, ShieldCheck, HeartHandshake, Award, MessageCircle, User } from 'lucide-react';

interface HeroProps {
  profile: MUAProfile;
  schedule: ScheduleBlock[];
  bookings: Booking[];
  bookedSlots?: BookedSlotSummary[] | null;
  config?: HomepageConfig['hero'];
  onOpenBookingWithDate?: (date: string) => void;
  onOpenBooking: () => void;
}

export const Hero: React.FC<HeroProps> = ({
  profile,
  schedule,
  bookings,
  bookedSlots,
  config = INITIAL_HOMEPAGE_CONFIG.hero,
  onOpenBookingWithDate,
  onOpenBooking,
}) => {
  const [checkDate, setCheckDate] = useState<string>('');
  const [checkResult, setCheckResult] = useState<{
    status: 'idle' | 'available' | 'booked' | 'blocked';
    message: string;
  }>({ status: 'idle', message: '' });

  const styles = resolveSectionStyles('hero', config.style);

  const handleCheckAvailability = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkDate) return;

    // Check if date is blocked in schedule
    const isBlocked = schedule.find((s) => s.date === checkDate && s.isFullDayBlocked);
    if (isBlocked) {
      setCheckResult({
        status: 'blocked',
        message: `Tanggal ${checkDate} tidak tersedia (${isBlocked.reason}). Silakan pilih tanggal alternatif.`,
      });
      return;
    }

    // Check confirmed bookings from live database slots (public/client) or full bookings (staff)
    const slotSource = Array.isArray(bookedSlots)
      ? bookedSlots.map((s) => ({
          eventDate: s.eventDate,
          status: s.status,
          hasBl: Boolean(s.hasBlCode),
        }))
      : bookings.map((b) => ({
          eventDate: b.eventDate,
          status: b.status,
          hasBl: Boolean(b.blCode),
        }));

    const existingBookings = slotSource.filter(
      (b) =>
        b.eventDate === checkDate &&
        b.status !== 'cancelled' &&
        (b.hasBl ||
          b.status === 'confirmed' ||
          b.status === 'reminder_sent' ||
          b.status === 'completed')
    );

    if (existingBookings.length >= 2) {
      setCheckResult({
        status: 'booked',
        message: `Slot tanggal ${checkDate} sudah terisi penuh (${existingBookings.length} jadwal terkonfirmasi). Hubungi kami via WhatsApp untuk pengecekan slot darurat.`,
      });
    } else if (existingBookings.length === 1) {
      setCheckResult({
        status: 'available',
        message: `Terdapat 1 jadwal terkonfirmasi pada ${checkDate} — tersisa 1 slot lagi! Sangat disarankan segera mengunci jadwal Anda.`,
      });
    } else {
      setCheckResult({
        status: 'available',
        message: `Kabar baik! Slot tanggal ${checkDate} masih sepenuhnya tersedia.`,
      });
    }
  };

  return (
    <section
      style={styles.sectionStyle}
      className={`relative overflow-hidden ${styles.paddingClass}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Split Hero 2-Column (Visual-first on mobile, balanced split on desktop) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-10 lg:gap-14 items-center">
          {/* Left Column: Typographic & CTA */}
          <div className={`order-2 lg:order-1 lg:col-span-7 space-y-4 sm:space-y-6 ${styles.textAlignClass}`}>
            {/* Unboxed Metadata Kicker */}
            {config.kicker && (
              <div
                style={styles.kickerStyle}
                className={`flex flex-wrap items-center ${styles.flexJustifyClass} gap-2 text-[11px] sm:text-xs uppercase tracking-widest text-stone-500 font-medium`}
              >
                <span>{config.kicker}</span>
              </div>
            )}

            <h1
              style={styles.headingStyle}
              className={`${styles.headingSizeClass} tracking-tight text-stone-900 [text-wrap:balance]`}
            >
              {config.headline}
            </h1>

            <p
              style={styles.bodyStyle}
              className={`${styles.bodySizeClass} text-stone-600 max-w-2xl ${styles.blockAlignClass}`}
            >
              {config.subtitle}
            </p>

            {/* CTAs (Side-by-side thumb grid on mobile, inline flex on desktop) */}
            <div className={`pt-1 sm:pt-2 grid grid-cols-2 sm:flex sm:flex-wrap items-center ${styles.flexJustifyClass} gap-2`}>
              <button
                type="button"
                onClick={onOpenBooking}
                style={styles.buttonStyle}
                className={`h-9 px-3.5 text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-all shadow-xs flex items-center justify-center gap-1.5 group whitespace-nowrap ${styles.buttonTextClass}`}
              >
                <span className="truncate">{config.primaryCtaText}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </button>

              {config.secondaryCtaText && (
                <a
                  href="#paket-harga"
                  style={{
                    fontFamily: styles.buttonStyle.fontFamily,
                  }}
                  className={`h-9 px-3.5 text-stone-700 hover:text-stone-950 bg-stone-100 hover:bg-stone-200/80 rounded-lg transition-colors flex items-center justify-center whitespace-nowrap ${styles.buttonTextClass}`}
                >
                  <span className="truncate">{config.secondaryCtaText}</span>
                </a>
              )}

              {config.whatsappCtaText && (
                <a
                  href={`https://wa.me/${profile.whatsappNumber}?text=${encodeURIComponent(
                    `Halo ${profile.atelierName}, saya ingin konsultasi terkait ketersediaan jadwal dekorasi & tata rias acara.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs text-stone-600 hover:text-stone-900 font-medium px-2 py-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{config.whatsappCtaText}</span>
                </a>
              )}
            </div>

            {/* Quick Interactive Date Checker Card */}
            {config.showDateChecker && (
              <div className="pt-2 sm:pt-4">
                <div className="bg-white/85 backdrop-blur-xs border border-stone-200/80 rounded-xl p-4 sm:p-5 shadow-xs text-left">
                  <div className="flex items-center gap-2 mb-2.5">
                    <Calendar className="w-4 h-4 text-stone-600 shrink-0" />
                    <span className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
                      {config.dateCheckerTitle}
                    </span>
                  </div>
                  <form onSubmit={handleCheckAvailability} className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="relative w-full min-w-0 sm:flex-1">
                      <input
                        type="date"
                        min={new Date().toISOString().split('T')[0]}
                        value={checkDate}
                        aria-label="Pilih tanggal acara"
                        onChange={(e) => {
                          setCheckDate(e.target.value);
                          setCheckResult({ status: 'idle', message: '' });
                        }}
                        className={`w-full min-w-0 max-w-full block h-9 px-3 text-[16px] sm:text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stone-400 text-left ${
                          checkDate
                            ? 'text-stone-800'
                            : 'text-transparent sm:text-stone-500 max-sm:[&::-webkit-calendar-picker-indicator]:opacity-0'
                        }`}
                        required
                      />
                      {!checkDate && (
                        <span
                          aria-hidden="true"
                          className="sm:hidden pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-400"
                        >
                          Pilih tanggal acara
                        </span>
                      )}
                      {!checkDate && (
                        <Calendar
                          aria-hidden="true"
                          className="sm:hidden pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400"
                        />
                      )}
                    </div>
                    <button
                      type="submit"
                      style={styles.buttonStyle}
                      className={`w-full sm:w-auto h-9 px-3.5 text-xs bg-stone-800 text-white hover:bg-stone-950 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center ${styles.buttonTextClass}`}
                    >
                      Periksa Slot
                    </button>
                  </form>

                  {/* Result alert */}
                  {checkResult.status !== 'idle' && (
                    <div
                      className={`mt-3 p-3 rounded-lg text-xs flex items-start gap-2 ${
                        checkResult.status === 'available'
                          ? 'bg-emerald-50/80 text-emerald-800 border border-emerald-200/60'
                          : 'bg-rose-50/80 text-rose-800 border border-rose-200/60'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p>{checkResult.message}</p>
                        {checkResult.status === 'available' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenBookingWithDate && checkDate) {
                                onOpenBookingWithDate(checkDate);
                              } else {
                                onOpenBooking();
                              }
                            }}
                            className="mt-1.5 font-semibold underline hover:no-underline text-emerald-900 text-xs block"
                          >
                            Lanjutkan Kunci Slot Ini Sekarang &rarr;
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Hero Visual Showcase (Top on mobile so beauty work leads immediately) */}
          <div className="order-1 lg:order-2 lg:col-span-5 relative">
            <div className="relative mx-auto max-w-lg lg:max-w-none">
              <div className="overflow-hidden rounded-2xl border border-stone-200/80 shadow-md bg-stone-100 aspect-4/3 sm:aspect-3/4">
                {profile.heroImage?.trim() ? (
                  <img
                    src={profile.heroImage}
                    alt={`Karya Dekorasi & Tata Rias Pengantin by ${profile.atelierName}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top hover:scale-102 transition-transform duration-700"
                  />
                ) : null}
              </div>

              {/* Floating Artist Monograph Note (Inset cleanly inside mobile frame, offset on desktop) */}
              {(profile.artistName || profile.portraitImage?.trim() || config.artistBadgeRole) && (
                <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:-bottom-5 sm:-left-6 bg-white/95 backdrop-blur-md border border-stone-200/80 rounded-xl p-2.5 sm:p-3.5 shadow-lg sm:max-w-64">
                  <div className="flex items-center gap-2.5 sm:gap-3">
                    {profile.portraitImage?.trim() ? (
                      <img
                        src={profile.portraitImage}
                        alt={profile.artistName || profile.atelierName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-stone-200 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-stone-100 border border-stone-200 shrink-0 flex items-center justify-center text-stone-400">
                        <User className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      {profile.artistName && (
                        <p className="text-xs font-semibold text-stone-900 leading-tight truncate">
                          {profile.artistName}
                        </p>
                      )}
                      {config.artistBadgeRole && (
                        <p className="text-[11px] text-stone-500 leading-tight truncate">
                          {config.artistBadgeRole}
                        </p>
                      )}
                      {config.artistRatingLabel && (
                        <div className="flex items-center gap-1 mt-0.5 text-amber-500 text-[11px]">
                          <span>★★★★★</span>
                          <span className="text-stone-600 font-medium text-[10px] truncate">{config.artistRatingLabel}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Supporting Proof Bar (Adjacency to Hero Claim) */}
        {config.showProofBar && config.proofItems.length > 0 && (
          <div className="mt-10 sm:mt-16 pt-6 sm:pt-8 border-t border-stone-200/70 grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 text-stone-700">
            {config.proofItems.map((item, idx) => {
              const Icons = [Award, ShieldCheck, HeartHandshake, MessageCircle];
              const Icon = Icons[idx % Icons.length];
              return (
                <div key={idx} className="flex items-start gap-2.5 sm:gap-3">
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-stone-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-stone-900">{item.title}</p>
                    <p className="text-[11px] sm:text-xs text-stone-500 mt-0.5">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
