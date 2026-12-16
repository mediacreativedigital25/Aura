import React, { useState } from 'react';
import { ChevronDown, MessageCircle } from 'lucide-react';
import { MUAProfile, HomepageConfig } from '../types/mua';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';

interface FAQSectionProps {
  profile: MUAProfile;
  config?: HomepageConfig['faq'];
}

export const FAQSection: React.FC<FAQSectionProps> = ({
  profile,
  config = INITIAL_HOMEPAGE_CONFIG.faq,
}) => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const faqs = config.items || [];

  const styles = resolveSectionStyles('faq', config.style);

  return (
    <section
      id="faq"
      style={styles.sectionStyle}
      className={`${styles.paddingClass} bg-[#FAF8F5]`}
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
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

        {/* Accordion list */}
        <div className="space-y-3.5">
          {faqs.map((faq, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div
                key={faq.id || idx}
                className="bg-white rounded-xl border border-stone-200/90 overflow-hidden transition-all duration-200 shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="w-full p-5 text-left flex items-center justify-between gap-4 hover:bg-stone-50/70 transition-colors"
                >
                  <span
                    style={{
                      fontFamily: styles.headingStyle.fontFamily,
                    }}
                    className="text-base sm:text-lg font-medium text-stone-900"
                  >
                    {faq.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-stone-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-stone-900' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-1 text-xs sm:text-sm text-stone-600 leading-relaxed border-t border-stone-100">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* WhatsApp Help CTA */}
        {config.showWhatsappCta && (
          <div className="mt-12 p-6 bg-stone-100/70 rounded-2xl border border-stone-200/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-stone-900">
                  {config.whatsappCtaTitle}
                </p>
                <p className="text-xs text-stone-500">
                  {config.whatsappCtaSubtitle}
                </p>
              </div>
            </div>

            <a
              href={`https://wa.me/${profile.whatsappNumber}?text=${encodeURIComponent(
                `Halo ${profile.atelierName}, saya ingin konsultasi lebih lanjut terkait reservasi makeup.`
              )}`}
              target="_blank"
              rel="noreferrer"
              style={styles.buttonStyle}
              className={`h-9 px-3.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 shadow-xs shrink-0 ${styles.buttonTextClass}`}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
              <span>Chat WhatsApp Studio</span>
            </a>
          </div>
        )}
      </div>
    </section>
  );
};

