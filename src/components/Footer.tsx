import React from 'react';
import { MUAProfile, HomepageConfig } from '../types/mua';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { resolveSectionStyles } from '../lib/homepageStyles';
import { getSafeHref } from '../lib/safeUrl';
import { MapPin, Phone, Instagram, Clock, Lock, ExternalLink, ShieldCheck } from 'lucide-react';

interface FooterProps {
  profile: MUAProfile;
  config?: HomepageConfig['footer'];
  homepageConfig?: HomepageConfig;
  onOpenAdmin: () => void;
  onOpenBooking: () => void;
  onOpenOrderTracker?: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  profile,
  config = INITIAL_HOMEPAGE_CONFIG.footer,
  homepageConfig = INITIAL_HOMEPAGE_CONFIG,
  onOpenAdmin,
  onOpenBooking,
  onOpenOrderTracker,
}) => {
  // Build comprehensive multi-level Indonesian address from profile
  const addressHierarchy = [
    profile.studioAddress,
    profile.village ? `Kel. ${profile.village}` : null,
    profile.district ? `Kec. ${profile.district}` : null,
    profile.city,
    profile.province,
  ].filter(Boolean);

  const fullAddressText = addressHierarchy.join(', ');

  const hasGps = Boolean(profile.latitude && profile.longitude);
  const mapsDestination =
    profile.mapsUrl ||
    (hasGps
      ? `https://maps.google.com/?q=${profile.latitude},${profile.longitude}`
      : fullAddressText
      ? `https://maps.google.com/?q=${encodeURIComponent(fullAddressText)}`
      : '');

  const cleanWaNumber = (profile.whatsappNumber || '').replace(/[^0-9]/g, '');
  const cleanIgHandle = (profile.instagramHandle || '').replace('@', '').trim();
  const styles = resolveSectionStyles('footer', config.style);

  return (
    <footer
      style={styles.sectionStyle}
      className={`bg-stone-900 text-stone-300 ${styles.paddingClass} border-t border-stone-800`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-stone-800">
          {/* Brand & Artist info - sourced directly from Profile & Alamat */}
          <div className={`md:col-span-5 space-y-4 ${styles.textAlignClass}`}>
            <div className={`flex items-center ${styles.flexJustifyClass} gap-3`}>
              {profile.brandLogo && (
                <img
                  src={profile.brandLogo}
                  alt={`Logo ${profile.atelierName}`}
                  className="h-10 w-auto max-w-36 object-contain shrink-0 rounded-md bg-white/95 p-1"
                />
              )}
              <div>
                <h3
                  style={styles.headingStyle}
                  className={`${styles.headingSizeClass} text-white`}
                >
                  {profile.atelierName}
                </h3>
                {profile.artistName && (
                  <p
                    style={styles.kickerStyle}
                    className="text-[11px] text-amber-200/90 font-medium"
                  >
                    Lead Artist: {profile.artistName}
                  </p>
                )}
              </div>
            </div>

            <p
              style={styles.bodyStyle}
              className={`${styles.bodySizeClass} text-stone-400 max-w-sm ${styles.blockAlignClass}`}
            >
              {profile.tagline || profile.bio || config.description}
            </p>

            {config.ctaButtonText && (
              <div className={`pt-2 flex ${styles.flexJustifyClass}`}>
                <button
                  type="button"
                  onClick={onOpenBooking}
                  style={styles.buttonStyle}
                  className={`h-9 px-3.5 text-stone-900 bg-amber-200 hover:bg-amber-100 rounded-lg transition-colors shadow-xs inline-flex items-center justify-center whitespace-nowrap ${styles.buttonTextClass}`}
                >
                  {config.ctaButtonText}
                </button>
              </div>
            )}
          </div>

          {/* Quick Links */}
          <div className="md:col-span-3 space-y-3">
            <h4
              style={styles.headingStyle.color ? { color: styles.headingStyle.color } : undefined}
              className="text-xs font-semibold text-white uppercase tracking-wider"
            >
              Navigasi Halaman
            </h4>
            <ul className="space-y-2 text-xs text-stone-400">
              {homepageConfig.portfolio?.visible && (
                <li>
                  <a href="#portofolio" className="hover:text-white transition-colors">
                    Portofolio Riasan
                  </a>
                </li>
              )}
              {homepageConfig.whyChooseUs?.visible && (
                <li>
                  <a href="#alasan-kami" className="hover:text-white transition-colors">
                    Alasan Memilih Kami
                  </a>
                </li>
              )}
              {homepageConfig.services?.visible && (
                <li>
                  <a href="#layanan-kami" className="hover:text-white transition-colors">
                    Layanan Kami
                  </a>
                </li>
              )}
              {homepageConfig.reviews?.visible && (
                <li>
                  <a href="#ulasan" className="hover:text-white transition-colors">
                    Apa Kata Mereka (Ulasan)
                  </a>
                </li>
              )}
              {homepageConfig.pricing?.visible && (
                <li>
                  <a href="#paket-harga" className="hover:text-white transition-colors">
                    Harga dan Paket
                  </a>
                </li>
              )}
              {homepageConfig.blog?.visible && (
                <li>
                  <a href="#blog" className="hover:text-white transition-colors">
                    Blog & Tips Kecantikan
                  </a>
                </li>
              )}
              {homepageConfig.faq?.visible && (
                <li>
                  <a href="#faq" className="hover:text-white transition-colors">
                    FAQ & Bantuan
                  </a>
                </li>
              )}
              {onOpenOrderTracker && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenOrderTracker}
                    className="hover:text-white transition-colors text-left"
                  >
                    Cek Status Pesanan
                  </button>
                </li>
              )}
            </ul>
          </div>

          {/* Contact & Studio Location - sourced directly from Profile & Alamat */}
          <div className="md:col-span-4 space-y-3">
            <h4
              style={styles.headingStyle.color ? { color: styles.headingStyle.color } : undefined}
              className="text-xs font-semibold text-white uppercase tracking-wider"
            >
              Informasi &amp; Kontak Resmi
            </h4>
            <ul className="space-y-2.5 text-xs text-stone-400">
              {/* Alamat Administratif Lengkap */}
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-amber-200/90 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span className="leading-snug block text-stone-300">
                    {fullAddressText || 'Alamat operasional belum diatur'}
                  </span>
                  {hasGps && (
                    <span className="inline-block text-[11px] font-mono text-stone-400">
                      GPS: {profile.latitude}, {profile.longitude}
                    </span>
                  )}
                  {getSafeHref(mapsDestination, { allowImageDataUrl: false, allowMedia: false }) && (
                    <div>
                      <a
                        href={getSafeHref(mapsDestination, { allowImageDataUrl: false, allowMedia: false })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-amber-200/90 hover:underline inline-flex items-center gap-1"
                      >
                        <span>Buka Petunjuk Arah Google Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              </li>

              {/* WhatsApp Publik */}
              {profile.whatsappNumber && (
                <li className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-stone-400 shrink-0" />
                  <a
                    href={`https://wa.me/${cleanWaNumber}?text=${encodeURIComponent(
                      `Halo ${profile.atelierName}, saya ingin konsultasi layanan & jadwal rias.`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-white transition-colors"
                  >
                    WhatsApp: +{profile.whatsappNumber}
                  </a>
                </li>
              )}

              {/* Instagram Handle */}
              {profile.instagramHandle && (
                <li className="flex items-center gap-2.5">
                  <a
                    href={`https://instagram.com/${cleanIgHandle}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2.5 hover:text-white transition-colors"
                  >
                    <Instagram className="w-4 h-4 text-stone-400 shrink-0" />
                    <span>Instagram: {profile.instagramHandle}</span>
                  </a>
                </li>
              )}

              {/* Jam Operasional */}
              {profile.operationalHours && (
                <li className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-stone-400 shrink-0" />
                  <span>{profile.operationalHours}</span>
                </li>
              )}

              {/* DP Policy info if configured */}
              {Boolean(profile.dpPercentage) && (
                <li className="flex items-center gap-2.5 pt-0.5">
                  <ShieldCheck className="w-4 h-4 text-stone-400 shrink-0" />
                  <span className="text-stone-400">Minimal DP Reservasi: {profile.dpPercentage}%</span>
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Quiet Bottom Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-400">
          <p>
            &copy; {new Date().getFullYear()} {profile.atelierName}. Seluruh Hak Cipta Dilindungi.
          </p>

          <div className="flex items-center gap-4">
            <span className="text-stone-400">{config.bottomNote || 'Platform Layanan & Reservasi Privat'}</span>
            {config.showAdminLink === true && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href="/auth/login"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenAdmin();
                  }}
                  className="text-stone-400 hover:text-white transition-colors inline-flex items-center gap-1 font-medium"
                >
                  <Lock className="w-3 h-3" />
                  <span>Dashboard Admin</span>
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
