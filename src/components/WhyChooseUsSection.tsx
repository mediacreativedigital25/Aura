import React, { useState, useEffect } from 'react';
import { Award, ShieldCheck, HeartHandshake, Clock, MessageCircle, Eye, X, CheckCircle2 } from 'lucide-react';
import { HomepageConfig } from '../types/mua';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';

interface WhyChooseUsSectionProps {
  config?: HomepageConfig['whyChooseUs'];
}

interface SelectedPillar {
  title: string;
  desc: string;
  Icon: React.ComponentType<{ className?: string }>;
  index: number;
}

export const WhyChooseUsSection: React.FC<WhyChooseUsSectionProps> = ({
  config = INITIAL_HOMEPAGE_CONFIG.whyChooseUs,
}) => {
  const icons = [ShieldCheck, HeartHandshake, Clock, Eye, MessageCircle, Award];
  const [selectedPillar, setSelectedPillar] = useState<SelectedPillar | null>(null);

  useEffect(() => {
    if (!selectedPillar) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPillar(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedPillar]);

  const styles = resolveSectionStyles('whyChooseUs', config.style);

  return (
    <section
      id="alasan-kami"
      style={styles.sectionStyle}
      className={`${styles.paddingClass} bg-stone-100/60 border-y border-stone-200/70`}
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

        {/* Reasons Grid: 2 cols on mobile, 3 cols on tablet, 4 cols on desktop */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {config.items.map((item, idx) => {
            const Icon = icons[idx % icons.length];
            return (
              <div
                key={item.id || idx}
                onClick={() => setSelectedPillar({ title: item.title, desc: item.desc, Icon, index: idx })}
                className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-stone-200/90 shadow-xs hover:shadow-md hover:border-stone-400 transition-all cursor-pointer group flex flex-col justify-between"
              >
                <div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-stone-100 text-stone-800 flex items-center justify-center mb-2.5 sm:mb-3 group-hover:bg-stone-900 group-hover:text-white transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3
                    style={{
                      fontFamily: styles.headingStyle.fontFamily,
                    }}
                    className="text-sm sm:text-base font-medium text-stone-900 mb-1 sm:mb-1.5 line-clamp-2 group-hover:text-stone-700 transition-colors"
                  >
                    {item.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-stone-600 leading-relaxed line-clamp-3">
                    {item.desc}
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-stone-100 flex items-center justify-between text-[10px] text-stone-400">
                  <span>Komitmen #{idx + 1}</span>
                  <span className="text-stone-700 font-medium group-hover:translate-x-0.5 transition-transform">Detail &rarr;</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Smooth Popup Modal */}
      {selectedPillar && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setSelectedPillar(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-stone-200 animate-in fade-in zoom-in-95 duration-200 relative"
          >
            <button
              type="button"
              onClick={() => setSelectedPillar(null)}
              className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4 pr-10">
              <div className="w-12 h-12 rounded-xl bg-stone-900 text-amber-200 flex items-center justify-center shadow-xs shrink-0">
                <selectedPillar.Icon className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <span className="text-xs uppercase tracking-wider text-stone-500 font-semibold block">
                  Komitmen Pelayanan #{selectedPillar.index + 1}
                </span>
                <h3
                  style={{ fontFamily: styles.headingStyle.fontFamily }}
                  className="text-xl sm:text-2xl text-stone-900 font-normal"
                >
                  {selectedPillar.title}
                </h3>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-stone-700 leading-relaxed bg-stone-50 p-4 rounded-xl border border-stone-200/60 mb-5">
              {selectedPillar.desc}
            </p>

            <div className="space-y-2.5 text-xs text-stone-600">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Didukung oleh produk high-end dan teknik aplikatif profesional berpengalaman.</span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Garansi kualitas tata rias tahan lama dan instalasi dekorasi yang rapi hingga acara selesai.</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
