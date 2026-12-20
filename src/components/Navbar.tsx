import React, { useState, useEffect } from 'react';
import { MUAProfile, HomepageConfig } from '../types/mua';
import { INITIAL_HOMEPAGE_CONFIG } from '../data/initialData';
import { getAuthUser, subscribeAuthSession, restoreAuthSession } from '../lib/authSession';
import { User, Menu, X } from 'lucide-react';

interface NavbarProps {
  profile: MUAProfile;
  homepageConfig?: HomepageConfig;
  cartCount?: number;
  onOpenBooking?: () => void;
  onOpenCart?: () => void;
  onOpenCheckout?: () => void;
  onOpenOrderTracker?: () => void;
  onOpenAdmin: () => void;
  onNavigateHome?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  profile,
  homepageConfig = INITIAL_HOMEPAGE_CONFIG,
  cartCount = 0,
  onOpenCart,
  onOpenOrderTracker,
  onOpenAdmin,
  onNavigateHome,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ name: string; role: string } | null>(() => {
    const u = getAuthUser();
    return u ? { name: u.name, role: u.role } : null;
  });

  useEffect(() => {
    const syncUser = () => {
      const u = getAuthUser();
      setCurrentUser(u ? { name: u.name, role: u.role } : null);
    };
    const unsubscribe = subscribeAuthSession(syncUser);
    restoreAuthSession().then((u) => {
      setCurrentUser(u ? { name: u.name, role: u.role } : null);
    });
    return unsubscribe;
  }, []);

  const showPricingLink = homepageConfig?.pricing?.visible !== false;
  const showPortfolioLink = homepageConfig?.portfolio?.visible !== false;
  const showClientAuth = homepageConfig?.showClientAuth === true;

  const handleAnchorScroll = (e: React.MouseEvent<HTMLAnchorElement>, targetId: string) => {
    const el = document.getElementById(targetId);
    if (el) {
      e.preventDefault();
      el.scrollIntoView({ behavior: 'smooth' });
      setMobileMenuOpen(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-stone-200/70 transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 sm:gap-8 h-14 sm:h-16">
          {/* Zona Kiri: Logo & Nama Brand */}
          <a
            href="/"
            onClick={(e) => {
              if (onNavigateHome) {
                e.preventDefault();
                onNavigateHome();
              }
            }}
            className="inline-flex items-center gap-2 font-serif text-lg sm:text-xl font-normal tracking-tight text-stone-900 whitespace-nowrap min-w-0 shrink"
          >
            {profile.brandLogo && (
              <img
                src={profile.brandLogo}
                alt={`Logo ${profile.atelierName}`}
                className="h-7 sm:h-8 w-auto max-w-20 sm:max-w-28 object-contain shrink-0 rounded"
              />
            )}
            <span className="truncate">{profile.atelierName}</span>
          </a>

          {/* Zona Tengah: Paket & Harga, Portofolio, Cek Pesanan */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden md:flex items-center gap-6 text-xs font-medium text-stone-600"
          >
            {showPricingLink && (
              <a
                href="#paket-harga"
                onClick={(e) => handleAnchorScroll(e, 'paket-harga')}
                className="hover:text-stone-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Paket &amp; Harga
              </a>
            )}
            {showPortfolioLink && (
              <a
                href="#portofolio"
                onClick={(e) => handleAnchorScroll(e, 'portofolio')}
                className="hover:text-stone-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Portofolio
              </a>
            )}
            {onOpenOrderTracker && (
              <button
                type="button"
                onClick={onOpenOrderTracker}
                className="hover:text-stone-950 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Cek Pesanan
              </button>
            )}
          </nav>

          {/* Zona Kanan: Ikon Keranjang, Login / Daftar, & Menu Ringkas Mobile */}
          <div className="flex items-center gap-2 shrink-0">

            {(currentUser || showClientAuth) && (
              <a
                href={currentUser ? '/dashboard/' : '/auth/login'}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenAdmin();
                }}
                className="h-9 px-3.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title={
                  currentUser
                    ? `Masuk sebagai ${currentUser.name} (${currentUser.role})`
                    : 'Masuk atau Daftar Akun'
                }
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>{currentUser ? currentUser.name : 'Login / Daftar'}</span>
              </a>
            )}

            {(showPricingLink || showPortfolioLink || Boolean(onOpenOrderTracker)) && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="md:hidden h-9 w-9 flex items-center justify-center text-stone-700 hover:text-stone-950 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
                aria-label="Menu Navigasi"
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Compact Navigation Dropdown (hanya 3 tautan inti) */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-stone-200/80 bg-[#FAF8F5] px-4 py-2.5 shadow-sm">
          <nav className="flex flex-col gap-1 text-xs font-medium text-stone-700">
            {showPricingLink && (
              <a
                href="#paket-harga"
                onClick={(e) => handleAnchorScroll(e, 'paket-harga')}
                className="h-9 flex items-center px-2.5 rounded-lg hover:bg-stone-100 active:bg-stone-200/60"
              >
                Paket &amp; Harga
              </a>
            )}
            {showPortfolioLink && (
              <a
                href="#portofolio"
                onClick={(e) => handleAnchorScroll(e, 'portofolio')}
                className="h-9 flex items-center px-2.5 rounded-lg hover:bg-stone-100 active:bg-stone-200/60"
              >
                Portofolio
              </a>
            )}
            {onOpenOrderTracker && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenOrderTracker();
                }}
                className="h-9 flex items-center px-2.5 rounded-lg text-left hover:bg-stone-100 active:bg-stone-200/60"
              >
                Cek Pesanan
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  );
};
