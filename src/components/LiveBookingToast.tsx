import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Sparkles, X } from 'lucide-react';
import {
  LiveSalesNotificationConfig,
  PublicBookingProof,
  ServicePackage,
} from '../types/mua';
import { isSafeDisplayUrl } from '../lib/safeUrl';

interface LiveBookingToastProps {
  proofs: PublicBookingProof[];
  packages: ServicePackage[];
  config?: LiveSalesNotificationConfig;
  hidden?: boolean;
  onSelectPackageSection?: () => void;
}

const DISMISS_STORAGE_KEY = 'aura_live_sales_dismissed';

function formatRelativeTimeId(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return 'Baru saja';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSeconds < 60) return 'Baru saja';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} menit lalu`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Kemarin';
  if (diffDays < 30) return `${diffDays} hari lalu`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths} bulan lalu`;
}

export const LiveBookingToast: React.FC<LiveBookingToastProps> = ({
  proofs,
  packages,
  config,
  hidden = false,
  onSelectPackageSection,
}) => {
  const enabled = config?.enabled !== false;
  const sourceFilter = config?.sourceFilter === 'all_active' ? 'all_active' : 'confirmed_only';
  const nameFormat =
    config?.nameFormat === 'first_last_initial' ? 'first_last_initial' : 'first_name';

  const eligibleProofs = useMemo(() => {
    if (!enabled || !Array.isArray(proofs) || proofs.length === 0) return [];
    return proofs
      .filter((item) => {
        if (!item || !item.firstName || !item.serviceName) return false;
        if (sourceFilter === 'confirmed_only' && !item.isVerified) return false;
        return true;
      })
      .slice(0, 15);
  }, [enabled, proofs, sourceFilter]);

  const [isDismissed, setIsDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const hasShownFirstRef = useRef(false);

  // Reset index when eligible pool shrinks
  useEffect(() => {
    if (eligibleProofs.length === 0) {
      setIsVisible(false);
      setCurrentIndex(0);
      hasShownFirstRef.current = false;
      return;
    }
    setCurrentIndex((prev) => (prev >= eligibleProofs.length ? 0 : prev));
  }, [eligibleProofs.length]);

  // Rotation lifecycle: polite initial delay -> show 6s -> pause 14s -> next item
  useEffect(() => {
    if (!enabled || hidden || isDismissed || eligibleProofs.length === 0 || isPaused) {
      return;
    }

    if (!hasShownFirstRef.current) {
      const initialTimer = window.setTimeout(() => {
        hasShownFirstRef.current = true;
        setIsVisible(true);
      }, 4500);
      return () => window.clearTimeout(initialTimer);
    }

    if (isVisible) {
      const hideTimer = window.setTimeout(() => {
        setIsVisible(false);
      }, 6000);
      return () => window.clearTimeout(hideTimer);
    }

    const gapDuration = eligibleProofs.length > 1 ? 14000 : 22000;
    const nextTimer = window.setTimeout(() => {
      setCurrentIndex((prev) => (prev + 1) % eligibleProofs.length);
      setIsVisible(true);
    }, gapDuration);
    return () => window.clearTimeout(nextTimer);
  }, [enabled, hidden, isDismissed, eligibleProofs.length, isVisible, isPaused]);

  if (!enabled || isDismissed || eligibleProofs.length === 0) {
    return null;
  }

  const activeProof = eligibleProofs[currentIndex % eligibleProofs.length];
  if (!activeProof) return null;

  const displayName =
    nameFormat === 'first_last_initial' && activeProof.lastInitial
      ? `${activeProof.firstName} ${activeProof.lastInitial}`
      : activeProof.firstName;

  const matchedPackage = packages.find(
    (pkg) =>
      (activeProof.packageId && pkg.id === activeProof.packageId) ||
      pkg.name.toLowerCase() === activeProof.serviceName.toLowerCase()
  );
  const safeImage =
    matchedPackage?.image && isSafeDisplayUrl(matchedPackage.image)
      ? matchedPackage.image
      : '';

  const handleDismiss = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setIsVisible(false);
    setIsDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleCardClick = () => {
    if (onSelectPackageSection) {
      onSelectPackageSection();
      return;
    }
    const target = document.getElementById('paket-harga');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const shouldShow = isVisible && !hidden;

  return (
    <aside
      aria-live="polite"
      aria-label="Notifikasi reservasi terbaru"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className={`fixed z-30 bottom-[74px] left-3 right-3 mx-auto max-w-[340px] md:mx-0 md:bottom-5 md:left-5 md:right-auto md:w-[336px] transition-all duration-500 ease-out ${
        shouldShow
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <div
        role="button"
        tabIndex={shouldShow ? 0 : -1}
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardClick();
          }
        }}
        className="relative w-full text-left bg-white/95 backdrop-blur-md border border-stone-200/90 shadow-[0_12px_32px_rgba(28,25,23,0.12)] rounded-2xl p-2.5 pr-8 flex items-center gap-3 cursor-pointer hover:border-stone-300 hover:shadow-[0_14px_36px_rgba(28,25,23,0.16)] transition-all group"
      >
        <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-stone-100 border border-stone-200/70">
          {safeImage ? (
            <img
              src={safeImage}
              alt={activeProof.serviceName}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-50 to-stone-100 text-amber-700">
              <Sparkles className="w-4 h-4" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-stone-600 leading-tight truncate">
            <span className="font-semibold text-stone-900">{displayName}</span>{' '}
            baru saja booking
          </p>
          <p className="text-xs font-semibold text-stone-900 truncate mt-0.5">
            {activeProof.serviceName}
          </p>
          <div className="flex items-center gap-1.5 mt-1 text-[10px] text-stone-500">
            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium shrink-0">
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span>
                {activeProof.isVerified ? 'Jadwal Terkonfirmasi' : 'Pesanan Masuk'}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{formatRelativeTimeId(activeProof.createdAt)}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Tutup notifikasi booking"
          title="Tutup notifikasi"
          className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
