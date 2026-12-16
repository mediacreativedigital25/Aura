import React, { useState } from 'react';
import {
  Crown,
  Heart,
  GraduationCap,
  Camera,
  BookOpen,
  Users,
  ArrowRight,
  X,
  Calendar,
  CheckCircle2,
  Flower2,
  Sparkles,
  Layers,
} from 'lucide-react';
import { HomepageConfig, ServiceHighlightItem } from '../types/mua';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';

interface ServicesSectionProps {
  config?: HomepageConfig['services'];
  onSelectCategory?: (category: string) => void;
  onOpenBooking: () => void;
}

interface SelectedServiceModal {
  item: ServiceHighlightItem;
  Icon: React.ComponentType<{ className?: string }>;
}

export const ServicesSection: React.FC<ServicesSectionProps> = ({
  config = INITIAL_HOMEPAGE_CONFIG.services,
  onSelectCategory,
  onOpenBooking,
}) => {
  const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
    wedding: Crown,
    'decor-wedding': Flower2,
    engagement: Heart,
    'decor-lamaran': Sparkles,
    'decor-syukuran': Layers,
    decor: Flower2,
    graduation: GraduationCap,
    photoshoot: Camera,
    class: BookOpen,
    event: Users,
  };
  const fallbackIcons = [Crown, Flower2, Heart, Sparkles, Layers, GraduationCap, Camera, Users];
  const [selectedService, setSelectedService] = useState<SelectedServiceModal | null>(null);

  const selectedIsDecor = selectedService
    ? selectedService.item.id.startsWith('decor') ||
      /dekorasi|pelaminan|backdrop|pengajian/i.test(selectedService.item.title)
    : false;
  const selectedIsBundling = selectedService
    ? selectedService.item.id === 'event' ||
      /bundling|one-stop/i.test(`${selectedService.item.title} ${selectedService.item.tag}`)
    : false;

  const styles = resolveSectionStyles('services', config.style);

  return (
    <section
      id="layanan-kami"
      style={styles.sectionStyle}
      className={`${styles.paddingClass} bg-[#FAF8F5]`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className={`${styles.textAlignClass} max-w-2xl ${styles.blockAlignClass} mb-14`}>
          {config.kicker && (
            <div
              style={styles.kickerStyle}
              className={`flex items-center ${styles.flexJustifyClass} gap-2 text-xs uppercase tracking-widest text-stone-500 font-medium mb-3`}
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
            className={`mt-3 ${styles.bodySizeClass} text-stone-600`}
          >
            {config.subtitle}
          </p>
        </div>

        {/* Services Grid: 2 cols on mobile, 3 cols on tablet, 4 cols on desktop */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {config.items.map((srv, idx) => {
            const Icon = iconMap[srv.id] || fallbackIcons[idx % fallbackIcons.length];
            return (
              <div
                key={srv.id || idx}
                onClick={() => setSelectedService({ item: srv, Icon })}
                className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-stone-200/90 shadow-xs hover:shadow-md hover:border-stone-400 transition-all duration-300 flex flex-col justify-between cursor-pointer group"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-stone-400 mb-2.5 sm:mb-3">
                    <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-stone-100 text-stone-800 flex items-center justify-center group-hover:bg-stone-900 group-hover:text-amber-200 transition-colors">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-medium text-stone-500 truncate">{srv.tag}</span>
                  </div>

                  <h3
                    style={{
                      fontFamily: styles.headingStyle.fontFamily,
                    }}
                    className="text-sm sm:text-base font-medium text-stone-900 leading-snug line-clamp-2 group-hover:text-stone-700 transition-colors"
                  >
                    {srv.title}
                  </h3>
                  <p className="text-[10px] sm:text-xs font-medium text-stone-500 mt-0.5 italic truncate">
                    {srv.subtitle}
                  </p>
                  <p className="mt-1.5 text-[11px] sm:text-xs text-stone-600 leading-relaxed line-clamp-3">
                    {srv.desc}
                  </p>
                </div>

                <div className="mt-4 pt-2.5 border-t border-stone-100 flex items-center justify-between text-[11px] sm:text-xs text-stone-900 font-semibold">
                  <span className="group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
                    <span className="truncate">Detail Layanan</span>
                    <ArrowRight className="w-3 h-3 shrink-0" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Smooth Popup Modal */}
      {selectedService && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setSelectedService(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-stone-200 animate-in fade-in zoom-in-95 duration-200 relative"
          >
            <button
              type="button"
              onClick={() => setSelectedService(null)}
              className="absolute top-4 right-4 h-9 w-9 flex items-center justify-center rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4 pr-10">
              <div className="w-12 h-12 rounded-xl bg-stone-900 text-amber-200 flex items-center justify-center shadow-xs shrink-0">
                <selectedService.Icon className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] uppercase tracking-wider text-stone-500 font-semibold block truncate">
                  {selectedService.item.tag}
                </span>
                <h3
                  style={{ fontFamily: styles.headingStyle.fontFamily }}
                  className="text-xl sm:text-2xl text-stone-900 font-normal truncate"
                >
                  {selectedService.item.title}
                </h3>
              </div>
            </div>

            <p className="text-xs font-medium text-stone-600 italic mb-3">
              {selectedService.item.subtitle}
            </p>

            <p className="text-xs sm:text-sm text-stone-700 leading-relaxed bg-stone-50 p-4 rounded-xl border border-stone-200/60 mb-6">
              {selectedService.item.desc}
            </p>

            <div className="space-y-2 text-xs text-stone-600 mb-6">
              {selectedIsDecor ? (
                <>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Konsultasi palet warna bunga, ukuran backdrop, dan pencahayaan sesuai tema acara.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Pemasangan serta pembongkaran tepat waktu oleh tim instalasi profesional.</span>
                  </div>
                </>
              ) : selectedIsBundling ? (
                <>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Koordinasi satu atap antara tim dekorasi ruang dan tim tata rias wajah pengantin.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Palet warna serasi serta promo bundling saat digabung di keranjang pesanan.</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Konsultasi gaya riasan dan uji coba makeup (trial) tersedia sesuai paket.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Peralatan steril UV-C, produk teruji dermatologis, dan ketahanan prima hingga 14 jam.</span>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <a
                href="#paket-harga"
                onClick={() => {
                  if (onSelectCategory) {
                    onSelectCategory(selectedService.item.id);
                  }
                  setSelectedService(null);
                }}
                className="h-9 px-4 bg-stone-100 text-stone-900 hover:bg-stone-200 rounded-lg text-xs font-medium transition-colors inline-flex items-center justify-center whitespace-nowrap"
              >
                Cek Rincian Harga
              </a>
              <button
                type="button"
                onClick={() => {
                  setSelectedService(null);
                  onOpenBooking();
                }}
                style={styles.buttonStyle}
                className={`h-9 px-3.5 bg-stone-900 text-white hover:bg-stone-800 active:bg-stone-950 rounded-lg transition-colors shadow-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${styles.buttonTextClass}`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Booking Jadwal</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
