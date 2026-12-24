import React, { useState, useRef, useMemo } from 'react';
import {
  PortfolioItem,
  HomepageConfig,
  EventTypeItem,
  ServiceCategoryItem,
} from '../types/mua';
import {
  INITIAL_HOMEPAGE_CONFIG,
  INITIAL_EVENT_TYPES,
  INITIAL_SERVICE_CATEGORIES,
} from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';
import { ResponsiveFilterTabs } from './common/ResponsiveFilterTabs';
import { X, SlidersHorizontal, Eye, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

interface PortfolioSectionProps {
  portfolio: PortfolioItem[];
  config?: HomepageConfig['portfolio'];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  onBookLook?: (lookName: string) => void;
}

function getPortfolioDivision(item: PortfolioItem): string {
  if (item.serviceDivision) return item.serviceDivision;
  const hay = `${item.title} ${item.makeupLook} ${item.complexionType}`.toLowerCase();
  if (/decor|dekorasi|pelaminan|backdrop|syukuran|pengajian/.test(hay)) {
    return 'decor';
  }
  return 'makeup';
}

export const PortfolioSection: React.FC<PortfolioSectionProps> = ({
  portfolio,
  config = INITIAL_HOMEPAGE_CONFIG.portfolio,
  serviceCategories = INITIAL_SERVICE_CATEGORIES,
  eventTypes = INITIAL_EVENT_TYPES,
  onBookLook,
}) => {
  const [activeDivision, setActiveDivision] = useState<string>('all');
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [selectedItem, setSelectedItem] = useState<PortfolioItem | null>(null);
  const [activeSlide, setActiveSlide] = useState<number>(0);
  const carouselRef = useRef<HTMLDivElement>(null);

  const activeCategories = useMemo(
    () => serviceCategories.filter((c) => c.isActive),
    [serviceCategories]
  );

  const activeEventTypes = useMemo(
    () => eventTypes.filter((ev) => ev.isActive),
    [eventTypes]
  );

  // Before & After Interactive Slider State
  const [sliderPosition, setSliderPosition] = useState<number>(50);

  const filteredItems = useMemo(() => {
    return portfolio.filter((item) => {
      const div = getPortfolioDivision(item);
      const matchDivision = activeDivision === 'all' || div === activeDivision;
      const matchCategory = activeFilter === 'all' || item.category === activeFilter;
      return matchDivision && matchCategory;
    });
  }, [portfolio, activeDivision, activeFilter]);

  // Signature item for before & after demo (prefer makeup item with beforeImage)
  const signatureItem =
    portfolio.find((p) => p.beforeImage) ||
    portfolio.find((p) => getPortfolioDivision(p) === 'makeup') ||
    portfolio[0];

  const resetCarousel = () => {
    setActiveSlide(0);
    if (carouselRef.current) {
      carouselRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  };

  const handleDivisionChange = (divisionId: string) => {
    setActiveDivision(divisionId);
    resetCarousel();
  };

  const handleFilterChange = (categoryId: string) => {
    setActiveFilter(categoryId);
    resetCarousel();
  };

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || filteredItems.length === 0) return;
    const firstCard = el.firstElementChild as HTMLElement | null;
    const cardWidth = firstCard ? firstCard.offsetWidth + 14 : 280;
    const index = Math.round(el.scrollLeft / cardWidth);
    const clamped = Math.max(0, Math.min(filteredItems.length - 1, index));
    if (clamped !== activeSlide) {
      setActiveSlide(clamped);
    }
  };

  const scrollToSlide = (index: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(filteredItems.length - 1, index));
    const targetChild = el.children[clamped] as HTMLElement | undefined;
    if (targetChild) {
      el.scrollTo({
        left: targetChild.offsetLeft - 16,
        behavior: 'smooth',
      });
    }
    setActiveSlide(clamped);
  };

  const getDivisionLabel = (divisionId: string) => {
    const found = serviceCategories.find((c) => c.id === divisionId);
    if (found) {
      if (found.id === 'decor') return 'Dekorasi';
      if (found.id === 'makeup') return 'Tata Rias';
      return found.name;
    }
    if (divisionId === 'decor') return 'Dekorasi';
    if (divisionId === 'makeup') return 'Tata Rias';
    return divisionId;
  };

  const getCategoryLabel = (category: PortfolioItem['category']) => {
    const matched = eventTypes.find((ev) => ev.id === category);
    if (matched) return matched.name;
    if (category === 'wedding') return 'Pengantin';
    if (category === 'engagement') return 'Lamaran';
    if (category === 'graduation') return 'Wisuda';
    if (category === 'photoshoot') return 'Sesi Foto';
    if (category === 'event') return 'Syukuran / Acara';
    return category;
  };

  const selectedIsDecor = selectedItem ? getPortfolioDivision(selectedItem) === 'decor' : false;
  const styles = resolveSectionStyles('portfolio', config.style);

  return (
    <section
      id="portofolio"
      style={styles.sectionStyle}
      className={`${styles.paddingClass} bg-[#FAF8F5]`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Interactive Before & After Makeup Transformation Slider Section */}
        {config.showBeforeAfterSlider && (config.sliderAfterImage || config.sliderBeforeImage || signatureItem) && (
          <div id="transformasi" className="mb-10 sm:mb-16 bg-white border border-stone-200/90 rounded-2xl p-4 sm:p-8 shadow-xs">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
              {/* Description */}
              <div className="lg:col-span-5 space-y-3 sm:space-y-4">
                <div
                  style={styles.kickerStyle}
                  className="flex items-center gap-2 text-[11px] sm:text-xs font-semibold text-stone-500 uppercase tracking-widest"
                >
                  <span>{config.sliderKicker}</span>
                </div>
                <h3
                  style={styles.headingStyle}
                  className="text-2xl sm:text-3xl text-stone-900 font-normal"
                >
                  {config.sliderTitle || signatureItem?.title || 'Transformasi Riasan Pengantin'}
                </h3>
                <p
                  style={styles.bodyStyle}
                  className={`${styles.bodySizeClass} text-stone-600`}
                >
                  {config.sliderDesc}
                </p>

                {signatureItem && (
                  <div className="pt-1 space-y-1.5 text-xs text-stone-600">
                    <div className="flex items-start gap-2">
                      <span className="font-semibold text-stone-800 shrink-0">Tipe Kulit:</span>
                      <span>{signatureItem.complexionType}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="font-semibold text-stone-800 shrink-0">Look:</span>
                      <span>{signatureItem.makeupLook}</span>
                    </div>
                  </div>
                )}

                {signatureItem && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedItem(signatureItem)}
                      style={{
                        fontFamily: styles.buttonStyle.fontFamily,
                      }}
                      className={`h-9 w-full sm:w-auto px-3.5 text-stone-800 hover:text-stone-950 bg-stone-100 hover:bg-stone-200/80 active:bg-stone-200 rounded-lg transition-colors flex items-center justify-center sm:justify-start gap-1.5 ${styles.buttonTextClass}`}
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>Lihat Detail Produk yang Digunakan</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Slider Viewport */}
              <div className="lg:col-span-7">
                <div className="relative w-full max-w-xl mx-auto aspect-4/3 rounded-xl overflow-hidden select-none border border-stone-200 shadow-inner bg-stone-100 touch-pan-y">
                  {/* After Image (Full background) */}
                  <img
                    src={config.sliderAfterImage || signatureItem?.image}
                    alt={`${config.sliderTitle || signatureItem?.title || 'Riasan'} - Selesai Dirias`}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 bg-stone-950/75 backdrop-blur-sm text-stone-100 text-[10px] tracking-wider uppercase font-medium px-2 sm:px-2.5 py-1 rounded border border-white/10 z-10 pointer-events-none">
                    <span className="sm:hidden">After</span>
                    <span className="hidden sm:inline">Setelah Riasan (After)</span>
                  </div>

                  {/* Before Image (Clipped Left overlay with clipPath so aspect aligns 1:1) */}
                  <div
                    className="absolute inset-0"
                    style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
                  >
                    <img
                      src={config.sliderBeforeImage || signatureItem?.beforeImage || config.sliderAfterImage || signatureItem?.image}
                      alt={`${config.sliderTitle || signatureItem?.title || 'Riasan'} - Sebelum Dirias`}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                      style={{
                        filter: config.sliderBeforeImage || signatureItem?.beforeImage ? 'none' : 'grayscale(60%) contrast(90%)',
                      }}
                    />
                    <div className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 bg-stone-950/75 backdrop-blur-sm text-stone-100 text-[10px] tracking-wider uppercase font-medium px-2 sm:px-2.5 py-1 rounded border border-white/10 z-10 pointer-events-none">
                      <span className="sm:hidden">Before</span>
                      <span className="hidden sm:inline">Sebelum Rias (Before)</span>
                    </div>
                  </div>

                  {/* Vertical Divider Handle */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg pointer-events-none z-10"
                    style={{ left: `${sliderPosition}%` }}
                  >
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 sm:w-8 sm:h-8 bg-white rounded-full shadow-md flex items-center justify-center text-stone-800 border border-stone-200">
                      <SlidersHorizontal className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    </div>
                  </div>

                  {/* Invisible Range Input for Smooth Dragging */}
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={sliderPosition}
                    onChange={(e) => setSliderPosition(Number(e.target.value))}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-20"
                    aria-label="Slider Pembanding Before & After"
                  />
                </div>
                <p className="mt-2 text-center text-[11px] text-stone-500">
                  Geser kiri atau kanan untuk membandingkan transformasi riasan
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Section Header: Koleksi Dekorasi Acara & Tata Rias Pengantin */}
        <div className={`${styles.textAlignClass} max-w-2xl ${styles.blockAlignClass} mb-5 sm:mb-7`}>
          {config.kicker && (
            <div
              style={styles.kickerStyle}
              className={`flex items-center ${styles.flexJustifyClass} gap-2 text-[11px] sm:text-xs uppercase tracking-widest text-stone-500 font-medium mb-2 sm:mb-3`}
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
            className={`mt-2.5 sm:mt-3 ${styles.bodySizeClass} text-stone-600`}
          >
            {config.subtitle}
          </p>
        </div>

        {/* Division Switcher & Event Type Filter Tabs (Full comfortable width on tablet/desktop) */}
        <div className="max-w-6xl mx-auto mb-7 sm:mb-10 space-y-2.5 min-w-0">
          <ResponsiveFilterTabs
            ariaLabel="Filter Kategori Portofolio"
            variant="primary"
            surface="muted"
            align={
              styles.flexJustifyClass === 'justify-start'
                ? 'start'
                : styles.flexJustifyClass === 'justify-end'
                ? 'end'
                : 'center'
            }
            activeId={activeDivision}
            onChange={handleDivisionChange}
            activeStyle={
              config.style?.buttonBgColor || config.style?.buttonTextColor
                ? {
                    backgroundColor: config.style?.buttonBgColor,
                    color: config.style?.buttonTextColor,
                  }
                : undefined
            }
            options={[
              { id: 'all', label: 'Semua Karya' },
              ...activeCategories.map((c) => ({ id: c.id, label: c.name })),
            ]}
          />

          <ResponsiveFilterTabs
            ariaLabel="Filter Jenis Acara Portofolio"
            variant="secondary"
            surface="muted"
            align={
              styles.flexJustifyClass === 'justify-start'
                ? 'start'
                : styles.flexJustifyClass === 'justify-end'
                ? 'end'
                : 'center'
            }
            activeId={activeFilter}
            onChange={handleFilterChange}
            options={[
              { id: 'all', label: 'Semua Acara' },
              ...activeEventTypes.map((ev) => ({ id: ev.id, label: ev.name })),
            ]}
          />
        </div>

        {/* Portfolio Cards: 2 cols on mobile, 3 cols on tablet, 4 cols on desktop grid */}
        <div
          ref={carouselRef}
          onScroll={handleCarouselScroll}
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6"
        >
          {filteredItems.map((item) => {
            const division = getPortfolioDivision(item);
            const isDecor = division === 'decor';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedItem(item)}
                className="text-left group cursor-pointer bg-white rounded-xl border border-stone-200/80 overflow-hidden shadow-xs hover:shadow-md active:scale-[0.99] transition-all duration-300 flex flex-col justify-between w-full"
              >
                <div className="relative aspect-4/3 w-full overflow-hidden bg-stone-100">
                  <img
                    src={item.image}
                    alt={item.title || 'Foto Galeri'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-500"
                  />
                  <div className="hidden md:flex absolute inset-0 bg-stone-950/20 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center">
                    <span className="px-3 py-1.5 text-xs font-medium text-white bg-stone-900/85 backdrop-blur-xs rounded-lg shadow-xs">
                      {item.title ? (isDecor ? 'Lihat Detail Dekorasi →' : 'Lihat Rincian Look →') : 'Lihat Foto →'}
                    </span>
                  </div>
                </div>

                {(item.title || item.makeupLook || item.clientName) && (
                  <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between w-full">
                    <div>
                      <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-stone-500 mb-1">
                        <span className="uppercase font-semibold tracking-wider text-stone-700 truncate">
                          {getDivisionLabel(division)} · {getCategoryLabel(item.category)}
                        </span>
                        {item.clientName && (
                          <span className="truncate hidden sm:inline">{item.clientName}</span>
                        )}
                      </div>
                      {item.title && (
                        <h4
                          style={{ fontFamily: styles.headingStyle.fontFamily }}
                          className="text-sm sm:text-lg font-normal text-stone-900 leading-snug group-hover:text-stone-700 transition-colors line-clamp-2"
                        >
                          {item.title}
                        </h4>
                      )}
                      {item.makeupLook && (
                        <p className="mt-0.5 text-[11px] sm:text-xs text-stone-500 line-clamp-1 italic">
                          {item.makeupLook}
                        </p>
                      )}
                    </div>

                    <div className="mt-2.5 pt-2.5 border-t border-stone-100 flex items-center justify-between text-[11px] sm:text-xs text-stone-500">
                      <span className="truncate">{item.date}</span>
                      <span className="text-stone-900 font-medium group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5 shrink-0">
                        <span className="hidden sm:inline">Detail</span>
                        <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                      </span>
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Mobile Carousel Navigation & Slide Progress */}
        {filteredItems.length > 1 && (
          <div className="flex md:hidden items-center justify-between mt-3 pt-1">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-stone-600 tabular-nums">
                {activeSlide + 1} / {filteredItems.length}
              </span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {filteredItems.slice(0, 8).map((item, idx) => (
                  <span
                    key={item.id}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      idx === activeSlide
                        ? 'w-4 bg-stone-800'
                        : 'w-1.5 bg-stone-300'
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
                aria-label="Foto sebelumnya"
                className="h-9 w-9 flex items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 disabled:opacity-35 active:bg-stone-100 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToSlide(activeSlide + 1)}
                disabled={activeSlide >= filteredItems.length - 1}
                aria-label="Foto berikutnya"
                className="h-9 w-9 flex items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 disabled:opacity-35 active:bg-stone-100 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Empty state if category has no items */}
        {filteredItems.length === 0 && (
          <div className="text-center py-12 text-sm text-stone-500">
            Belum ada dokumentasi untuk kombinasi kategori ini.
          </div>
        )}
      </div>

      {/* Lightbox Modal Detail (Bottom sheet on mobile, centered dialog on desktop) */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative bg-white rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 animate-in fade-in zoom-in-95 duration-200"
          >
            {/* Close button */}
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-10 h-9 w-9 flex items-center justify-center rounded-full bg-stone-900/70 hover:bg-stone-900 text-white transition-colors"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Scrollable Body */}
            <div className="overflow-y-auto flex-1">
              {/* Modal Image */}
              <div className="aspect-4/3 sm:aspect-16/9 w-full bg-stone-100 overflow-hidden">
                <img
                  src={selectedItem.image}
                  alt={selectedItem.title || 'Foto Galeri'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Modal Content */}
              {(selectedItem.title ||
                selectedItem.description ||
                selectedItem.makeupLook ||
                selectedItem.complexionType ||
                (selectedItem.productsUsed && selectedItem.productsUsed.length > 0)) && (
                <div className="p-5 sm:p-8 space-y-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
                    <span className="uppercase tracking-wider font-semibold text-stone-800">
                      {getDivisionLabel(getPortfolioDivision(selectedItem))}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase tracking-wider font-medium text-stone-700">
                      {getCategoryLabel(selectedItem.category)}
                    </span>
                    {selectedItem.clientName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedItem.clientName}</span>
                      </>
                    )}
                    {selectedItem.date && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedItem.date}</span>
                      </>
                    )}
                  </div>

                  {selectedItem.title && (
                    <h3
                      style={{ fontFamily: styles.headingStyle.fontFamily }}
                      className="text-2xl sm:text-3xl text-stone-900 font-normal leading-snug"
                    >
                      {selectedItem.title}
                    </h3>
                  )}

                  {selectedItem.description && (
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      {selectedItem.description}
                    </p>
                  )}

                  {(selectedItem.makeupLook ||
                    selectedItem.complexionType ||
                    (selectedItem.productsUsed && selectedItem.productsUsed.length > 0)) && (
                    <div className="p-4 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2.5 text-xs text-stone-700">
                      {(selectedItem.makeupLook || selectedItem.complexionType) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {selectedItem.makeupLook && (
                            <div>
                              <span className="font-semibold text-stone-900 block mb-0.5">
                                {selectedIsDecor ? 'Konsep & Tema Dekorasi:' : 'Konsep Riasan:'}
                              </span>
                              <span>{selectedItem.makeupLook}</span>
                            </div>
                          )}
                          {selectedItem.complexionType && (
                            <div>
                              <span className="font-semibold text-stone-900 block mb-0.5">
                                {selectedIsDecor ? 'Area & Skala Instalasi:' : 'Karakter Kulit:'}
                              </span>
                              <span>{selectedItem.complexionType}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {selectedItem.productsUsed && selectedItem.productsUsed.length > 0 && (
                        <div className="pt-2 border-t border-stone-200/60">
                          <span className="font-semibold text-stone-900 block mb-1.5">
                            {selectedIsDecor ? 'Elemen & Properti Utama:' : 'Kombinasi Produk Utama:'}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedItem.productsUsed.map((prod, i) => (
                              <span
                                key={i}
                                className="px-2.5 py-1 bg-white text-stone-700 border border-stone-200 rounded-md text-[11px]"
                              >
                                {prod}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer CTA Bar */}
            <div className="px-5 py-4 sm:px-8 sm:py-5 border-t border-stone-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <p className="text-xs text-stone-500">
                {selectedIsDecor
                  ? 'Ingin konsep dekorasi serupa untuk acara Anda?'
                  : 'Ingin konsep riasan serupa untuk hari istimewa Anda?'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedItem(null);
                  if (onBookLook) {
                    onBookLook(selectedItem.title);
                  }
                }}
                className="w-full sm:w-auto h-9 px-4 text-xs font-medium bg-stone-900 text-white rounded-lg hover:bg-stone-800 active:bg-stone-950 transition-colors whitespace-nowrap"
              >
                {selectedIsDecor ? 'Booking Konsep Ini' : 'Booking Look Ini'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
