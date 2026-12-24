import React, { useState, useRef, useMemo } from 'react';
import { ClientReview, HomepageConfig, EventTypeItem } from '../types/mua';
import { INITIAL_HOMEPAGE_CONFIG, INITIAL_EVENT_TYPES } from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';
import { Star, CheckCircle, MessageSquarePlus, X, Heart, ChevronLeft, ChevronRight } from 'lucide-react';

interface ReviewsSectionProps {
  reviews: ClientReview[];
  config?: HomepageConfig['reviews'];
  eventTypes?: EventTypeItem[];
  onSubmitReview: (
    review: Omit<ClientReview, 'id' | 'createdAt' | 'isPublished'>
  ) => void | boolean | 'published' | 'moderated' | Promise<boolean | 'published' | 'moderated'>;
}

export const ReviewsSection: React.FC<ReviewsSectionProps> = ({
  reviews,
  config = INITIAL_HOMEPAGE_CONFIG.reviews,
  eventTypes = INITIAL_EVENT_TYPES,
  onSubmitReview,
}) => {
  const activeEventTypes = useMemo(
    () => eventTypes.filter((ev) => ev.isActive),
    [eventTypes]
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [eventType, setEventType] = useState(
    () => activeEventTypes[0]?.name || 'Akad & Resepsi Pernikahan'
  );
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [bookingCode, setBookingCode] = useState('');
  const [submittedToast, setSubmittedToast] = useState<null | 'published' | 'moderated'>(null);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [activeSlide, setActiveSlide] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showAllDesktop, setShowAllDesktop] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);

  const publishedReviews = reviews.filter((r) => r.isPublished);
  const hasMoreThanRow = publishedReviews.length > 4;

  // Compute average rating
  const avgRating =
    publishedReviews.length > 0
      ? (
          publishedReviews.reduce((acc, curr) => acc + curr.rating, 0) /
          publishedReviews.length
        ).toFixed(1)
      : '5.0';

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || publishedReviews.length === 0) return;
    const firstCard = el.firstElementChild as HTMLElement | null;
    const cardWidth = firstCard ? firstCard.offsetWidth + 12 : 280;
    const index = Math.round(el.scrollLeft / cardWidth);
    const clamped = Math.max(0, Math.min(publishedReviews.length - 1, index));
    if (clamped !== activeSlide) {
      setActiveSlide(clamped);
    }
  };

  const scrollToSlide = (index: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(publishedReviews.length - 1, index));
    const targetChild = el.children[clamped] as HTMLElement | undefined;
    if (targetChild) {
      el.scrollTo({
        left: targetChild.offsetLeft - 16,
        behavior: 'smooth',
      });
    }
    setActiveSlide(clamped);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName || !comment || isSubmitting) return;

    setSubmitError('');
    setIsSubmitting(true);
    try {
      const saved = await onSubmitReview({
        clientName,
        eventType,
        rating,
        comment,
        eventDate: eventDate || new Date().toISOString().split('T')[0],
        verifiedBookingCode: bookingCode || undefined,
      });

      if (saved === false) {
        setSubmitError(
          'Gagal menyimpan ulasan. Periksa koneksi internet Anda dan coba lagi.'
        );
        return;
      }

      setModalOpen(false);
      setSubmittedToast(saved === 'moderated' ? 'moderated' : 'published');
      setClientName('');
      setComment('');
      setBookingCode('');
      setTimeout(() => setSubmittedToast(null), 6000);
    } catch {
      setSubmitError('Terjadi kesalahan saat mengirim ulasan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const styles = resolveSectionStyles('reviews', config.style);

  return (
    <section
      id="ulasan"
      style={styles.sectionStyle}
      className={`${styles.paddingClass} bg-stone-100/60 border-t border-stone-200/70`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Compact Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-5 mb-5 sm:mb-7">
          <div className={styles.textAlignClass}>
            {config.kicker && (
              <div
                style={styles.kickerStyle}
                className={`flex items-center ${styles.flexJustifyClass} gap-2 text-[11px] uppercase tracking-widest text-stone-500 font-medium mb-1.5`}
              >
                <span>{config.kicker}</span>
              </div>
            )}
            <h2
              style={styles.headingStyle}
              className={`${styles.headingSizeClass} text-stone-900 tracking-tight [text-wrap:balance]`}
            >
              {config.title}
            </h2>
            <p
              style={styles.bodyStyle}
              className={`mt-1 ${styles.bodySizeClass} text-stone-600 max-w-xl ${styles.blockAlignClass}`}
            >
              {config.subtitle}
            </p>
          </div>

          {/* Aggregate Rating Scoreboard & Write Button */}
          <div className="bg-white sm:bg-transparent border border-stone-200/80 sm:border-0 rounded-xl px-3.5 py-2.5 sm:p-0 flex items-center justify-between md:justify-end gap-3 shrink-0">
            <div className="flex items-center gap-2 md:block text-left md:text-right">
              <div className="flex items-center gap-0.5 md:justify-end text-amber-500">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                ))}
              </div>
              <p className="text-[11px] sm:text-xs text-stone-600 md:mt-0.5">
                <span className="font-semibold text-stone-900 tabular-nums">{avgRating}/5.0</span>{' '}
                <span className="text-stone-500">({publishedReviews.length} ulasan)</span>
              </p>
            </div>

            {config.allowSubmitReview && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                style={styles.buttonStyle}
                className={`h-9 px-3.5 bg-stone-900 text-white hover:bg-stone-800 active:bg-stone-950 rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap shrink-0 ${styles.buttonTextClass}`}
              >
                <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                <span>Tulis Ulasan</span>
              </button>
            )}
          </div>
        </div>

        {/* Success Toast */}
        {submittedToast && (
          <div className="mb-4 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {submittedToast === 'moderated'
                ? 'Terima kasih! Ulasan Anda berhasil diterima dan sedang menunggu moderasi admin sebelum ditampilkan di halaman publik.'
                : 'Terima kasih! Ulasan terverifikasi Anda telah berhasil disimpan dan langsung ditampilkan ke galeri testimoni.'}
            </span>
          </div>
        )}

        {/* Reviews Carousel on Mobile, 4-Column Compact Grid on Desktop */}
        <div
          ref={carouselRef}
          onScroll={handleCarouselScroll}
          className="flex overflow-x-auto snap-x snap-mandatory scroll-pl-4 no-scrollbar gap-3 -mx-4 px-4 pb-2 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 lg:grid-cols-4 md:gap-4"
        >
          {publishedReviews.map((rev, idx) => {
            const isLong = rev.comment.length > 135 || (rev.adminReply && rev.adminReply.length > 85);
            const isExpanded = Boolean(expandedIds[rev.id]);
            const hiddenOnCollapsedDesktop = !showAllDesktop && idx >= 4 ? 'md:hidden' : '';

            return (
              <div
                key={rev.id}
                className={`bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs flex flex-col w-[82vw] max-w-[300px] shrink-0 snap-start md:w-auto md:max-w-none md:shrink ${hiddenOnCollapsedDesktop}`}
              >
                {/* Rating stars & verified indicator */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-0.5 text-amber-400">
                    {[...Array(rev.rating)].map((_, i) => (
                      <Star key={i} className="w-3 h-3 fill-amber-400" />
                    ))}
                  </div>

                  {rev.verifiedBookingCode && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-medium whitespace-nowrap">
                      <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>Terverifikasi</span>
                    </span>
                  )}
                </div>

                {/* Comment quote (clamped for slim uniform height) */}
                <p
                  className={`text-xs text-stone-700 leading-relaxed italic ${
                    !isExpanded ? 'line-clamp-4' : ''
                  }`}
                >
                  "{rev.comment}"
                </p>

                {/* Optional Admin Reply (Compact editorial hairline instead of heavy inner box) */}
                {rev.adminReply && (
                  <div className="mt-2.5 pl-2.5 border-l-2 border-stone-200 text-[11px] text-stone-600">
                    <p className="font-medium text-stone-800 flex items-center gap-1 mb-0.5">
                      <Heart className="w-2.5 h-2.5 text-rose-500 fill-rose-500 shrink-0" />
                      <span>Tanggapan Resmi</span>
                    </p>
                    <p className={`italic leading-snug ${!isExpanded ? 'line-clamp-2' : ''}`}>
                      {rev.adminReply}
                    </p>
                  </div>
                )}

                {isLong && (
                  <button
                    type="button"
                    onClick={() => toggleExpand(rev.id)}
                    className="mt-1.5 self-start text-[11px] font-medium text-stone-500 hover:text-stone-900 underline underline-offset-2"
                  >
                    {isExpanded ? 'Ringkas' : 'Selengkapnya'}
                  </button>
                )}

                {/* Client Info pinned cleanly after a subtle divider */}
                <div className="mt-auto pt-3">
                  <div className="pt-2.5 border-t border-stone-100 flex items-end justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-900 text-xs truncate">{rev.clientName}</p>
                      <p className="text-[11px] text-stone-500 truncate">{rev.eventType}</p>
                    </div>
                    <span className="text-[10px] text-stone-400 shrink-0 tabular-nums">{rev.eventDate}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Show All / Collapse Toggle when > 4 reviews */}
        {hasMoreThanRow && (
          <div className="hidden md:flex justify-center mt-4">
            <button
              type="button"
              onClick={() => setShowAllDesktop((prev) => !prev)}
              className="px-3.5 py-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 bg-white border border-stone-200/90 hover:border-stone-300 rounded-lg transition-colors"
            >
              {showAllDesktop
                ? 'Tampilkan ringkas'
                : `Lihat semua ${publishedReviews.length} ulasan`}
            </button>
          </div>
        )}

        {/* Mobile Carousel Navigation & Slide Progress */}
        {publishedReviews.length > 1 && (
          <div className="flex md:hidden items-center justify-between mt-3 pt-1">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-stone-600 tabular-nums">
                {activeSlide + 1} / {publishedReviews.length}
              </span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {publishedReviews.slice(0, 8).map((rev, idx) => (
                  <span
                    key={rev.id}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      idx === activeSlide ? 'w-4 bg-stone-800' : 'w-1.5 bg-stone-300'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollToSlide(activeSlide - 1)}
                disabled={activeSlide === 0}
                aria-label="Ulasan sebelumnya"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 disabled:opacity-35 active:bg-stone-100 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSlide(activeSlide + 1)}
                disabled={activeSlide >= publishedReviews.length - 1}
                aria-label="Ulasan berikutnya"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 disabled:opacity-35 active:bg-stone-100 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Review Submission Modal (Bottom sheet on mobile, centered dialog on desktop) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl border border-stone-200"
          >
            <div className="flex items-center justify-between px-5 py-4 sm:px-7 sm:py-5 border-b border-stone-100 shrink-0">
              <h3
                style={{ fontFamily: styles.headingStyle.fontFamily }}
                className="text-lg sm:text-xl text-stone-900 font-normal"
              >
                Bagikan Pengalaman Riasan Anda
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup form ulasan"
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-stone-500 hover:text-stone-800 hover:bg-stone-100 transition-colors"
              >
                <X className="w-5 h-5 sm:w-4 sm:h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-5 py-4 sm:px-7 sm:py-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1.5">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Nadia Salsabila"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="min-h-[44px] w-full px-3.5 py-2.5 border border-stone-200 rounded-xl sm:rounded-lg text-sm sm:text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Jenis Acara
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    className="min-h-[44px] w-full px-3.5 py-2.5 border border-stone-200 rounded-xl sm:rounded-lg text-sm sm:text-xs text-stone-900 bg-white focus:outline-none focus:ring-1 focus:ring-stone-400"
                  >
                    {activeEventTypes.map((ev) => (
                      <option key={ev.id} value={ev.name}>
                        {ev.name}
                      </option>
                    ))}
                    {!activeEventTypes.some((ev) => ev.name === eventType) && (
                      <option value={eventType}>{eventType}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    Kode Booking (Jika Ada)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: MUA-2026-XXXX"
                    value={bookingCode}
                    onChange={(e) => setBookingCode(e.target.value)}
                    className="min-h-[44px] w-full px-3.5 py-2.5 border border-stone-200 rounded-xl sm:rounded-lg text-sm sm:text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1.5">
                  Rating Kepuasan
                </label>
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setRating(star)}
                      aria-label={`Beri ${star} bintang`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-stone-50 active:scale-95 transition-transform"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          star <= rating
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-stone-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-1.5 text-xs font-semibold text-stone-700 tabular-nums">
                    {rating} dari 5 Bintang
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1.5">
                  Ulasan & Cerita Anda *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Ceritakan bagaimana hasil riasan, ketahanan makeup, keramahan tim MUA..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl sm:rounded-lg text-sm sm:text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                ></textarea>
              </div>

              {submitError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs">
                  {submitError}
                </div>
              )}

              <div className="pt-2 pb-1 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="w-full sm:w-auto px-3.5 py-1.5 text-xs text-stone-600 hover:text-stone-900 rounded-lg hover:bg-stone-100 font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto px-3.5 py-1.5 bg-stone-900 text-white rounded-lg hover:bg-stone-800 disabled:opacity-60 active:bg-stone-950 font-medium transition-colors text-xs"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Kirim Ulasan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
