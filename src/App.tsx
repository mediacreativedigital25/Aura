import React, { useState, useEffect } from 'react';
import { useMUAStore } from './lib/store';
import { getAuthUser } from './lib/authSession';
import { resolveTenantSeoMeta, buildTenantJsonLd } from './lib/seo';
import { ServicePackage, Booking } from './types/mua';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { PortfolioSection } from './components/PortfolioSection';
import { WhyChooseUsSection } from './components/WhyChooseUsSection';
import { ServicesSection } from './components/ServicesSection';
import { ReviewsSection } from './components/ReviewsSection';
import { PricingSection } from './components/PricingSection';
import { BlogSection } from './components/BlogSection';
import { FAQSection } from './components/FAQSection';
import { Footer } from './components/Footer';
import { BookingModal } from './components/BookingModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutPage } from './components/CheckoutPage';
import { OrderTrackingPage } from './components/OrderTrackingPage';
import { InvoiceModal } from './components/InvoiceModal';
import { LiveBookingToast } from './components/LiveBookingToast';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { MessageCircle, Sparkles, ShieldAlert } from 'lucide-react';

function withCurrentQuery(target: string): string {
  if (typeof window === 'undefined') return target;
  const search = window.location.search || '';
  if (!search) return target;
  if (target.startsWith('#')) {
    return `${window.location.pathname}${search}${target}`;
  }
  const [pathOnly, hashPart] = target.split('#');
  return `${pathOnly}${search}${hashPart ? `#${hashPart}` : ''}`;
}

function isDashboardLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path.startsWith('/auth/login') ||
    hash.startsWith('#/auth/login') ||
    hash === '#auth/login' ||
    path.startsWith('/dashboard') ||
    path.startsWith('/admin') ||
    hash.startsWith('#/dashboard') ||
    hash === '#dashboard' ||
    hash.startsWith('#/admin') ||
    hash === '#admin'
  );
}

function getDashboardSubTab(): string {
  if (typeof window === 'undefined') return 'overview';
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  
  const pathMatch = path.match(/^\/dashboard\/([a-z0-9-_]+)/i);
  if (pathMatch) return pathMatch[1];

  const hashMatch = hash.match(/^#\/?dashboard\/([a-z0-9-_]+)/i);
  if (hashMatch) return hashMatch[1];

  return 'overview';
}

function isCheckoutLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path.startsWith('/checkout') ||
    hash.startsWith('#/checkout') ||
    hash === '#checkout'
  );
}

function getOrderRouteInfo(): { isOrderView: boolean; orderCode: string } {
  if (typeof window === 'undefined') return { isOrderView: false, orderCode: '' };
  const path = window.location.pathname;
  const hash = window.location.hash;

  const hashOrderMatch = hash.match(/^#\/?pesanan\/([a-z0-9-_]+)/i);
  if (hashOrderMatch) {
    return { isOrderView: true, orderCode: hashOrderMatch[1].toUpperCase() };
  }
  const pathOrderMatch = path.match(/^\/pesanan\/([a-z0-9-_]+)/i);
  if (pathOrderMatch) {
    return { isOrderView: true, orderCode: pathOrderMatch[1].toUpperCase() };
  }

  const lowerPath = path.toLowerCase();
  const lowerHash = hash.toLowerCase();
  if (
    lowerPath.startsWith('/cek-pesanan') ||
    lowerHash === '#cek-pesanan' ||
    lowerHash.startsWith('#/cek-pesanan')
  ) {
    return { isOrderView: true, orderCode: '' };
  }

  return { isOrderView: false, orderCode: '' };
}

export default function App() {
  const {
    packages,
    portfolio,
    reviews,
    bookings,
    bookedSlots,
    liveBookingProofs,
    schedule,
    profile,
    settings,
    homepageConfig,
    platformSeo,
    cashAccounts,
    paymentTransactions,
    promotions,
    serviceCategories,
    eventTypes,
    addons,
    cart,
    recentOrders,
    expenses,
    isHydrated,
    tenant,
    tenantSuspended,
    store,
  } = useMUAStore();

  // Page-level view state: 'public' (/), 'dashboard' (/dashboard/), 'checkout' (#checkout), or 'order' (#cek-pesanan / #pesanan/:code)
  const [currentView, setCurrentView] = useState<
    'public' | 'dashboard' | 'checkout' | 'order'
  >(() => {
    if (isDashboardLocation()) return 'dashboard';
    if (isCheckoutLocation()) return 'checkout';
    if (getOrderRouteInfo().isOrderView) return 'order';
    return 'public';
  });

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (!isHydrated && currentView !== 'dashboard') return;
    const origin = window.location.origin;
    const pathname = window.location.pathname || '/';
    const brandName = (profile?.atelierName || tenant?.name || 'Aura Atelier').trim();
    const pageTitleOverride = tenantSuspended
      ? `${brandName} — Layanan Nonaktif Sementara`
      : currentView === 'checkout'
        ? `Checkout Reservasi – ${brandName}`
        : currentView === 'order'
          ? `Cek Pesanan – ${brandName}`
          : undefined;

    const meta = resolveTenantSeoMeta({
      profile,
      homepageConfig,
      platformSeo,
      tenantName: tenant?.name,
      origin,
      pathname,
      pageTitleOverride,
    });

    document.title = meta.title;

    const setMetaTag = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!content) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const effectiveRobots =
      currentView === 'public' && !tenantSuspended ? meta.robots : 'noindex, nofollow';

    setMetaTag('name', 'description', meta.description);
    setMetaTag('name', 'keywords', meta.keywords);
    setMetaTag('name', 'robots', effectiveRobots);
    setMetaTag('property', 'og:type', 'website');
    setMetaTag('property', 'og:locale', meta.locale);
    setMetaTag('property', 'og:site_name', meta.siteName);
    setMetaTag('property', 'og:title', meta.title);
    setMetaTag('property', 'og:description', meta.description);
    setMetaTag('property', 'og:url', meta.canonicalUrl);
    setMetaTag('property', 'og:image', meta.ogImage);
    setMetaTag('property', 'og:image:alt', meta.ogImage ? meta.title : '');
    setMetaTag('name', 'twitter:card', meta.ogImage ? 'summary_large_image' : 'summary');
    setMetaTag('name', 'twitter:title', meta.title);
    setMetaTag('name', 'twitter:description', meta.description);
    setMetaTag('name', 'twitter:image', meta.ogImage);

    let canonicalEl = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', meta.canonicalUrl);

    const syncIconLink = (rel: string, href: string) => {
      let iconEl = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
      if (!iconEl) {
        iconEl = document.createElement('link');
        iconEl.setAttribute('rel', rel);
        document.head.appendChild(iconEl);
      }
      if (/\.svg($|\?)/i.test(href)) {
        iconEl.setAttribute('type', 'image/svg+xml');
      } else if (/\.webp($|\?)/i.test(href)) {
        iconEl.setAttribute('type', 'image/webp');
      } else if (/\.png($|\?)/i.test(href)) {
        iconEl.setAttribute('type', 'image/png');
      } else {
        iconEl.removeAttribute('type');
      }
      iconEl.setAttribute('href', href);
    };
    const activeFavicon = meta.faviconUrl || '/favicon.svg';
    syncIconLink('icon', activeFavicon);
    syncIconLink('shortcut icon', activeFavicon);
    syncIconLink('apple-touch-icon', activeFavicon);

    const existingLd = document.getElementById('app-json-ld');
    if (effectiveRobots.startsWith('index')) {
      const jsonLd = buildTenantJsonLd({ meta, profile, homepageConfig, origin });
      let scriptEl = existingLd as HTMLScriptElement | null;
      if (!scriptEl) {
        scriptEl = document.createElement('script');
        scriptEl.id = 'app-json-ld';
        scriptEl.type = 'application/ld+json';
        document.head.appendChild(scriptEl);
      }
      scriptEl.textContent = JSON.stringify(jsonLd);
    } else if (existingLd) {
      existingLd.remove();
    }
  }, [isHydrated, profile, homepageConfig, platformSeo, tenant?.name, tenantSuspended, currentView]);

  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [selectedCatalogDate, setSelectedCatalogDate] = useState<string>('');
  const [checkoutInitialStep, setCheckoutInitialStep] = useState<1 | 2 | 3>(1);
  const [activeOrderBooking, setActiveOrderBooking] = useState<Booking | null>(null);
  const [activeOrderCode, setActiveOrderCode] = useState<string>(
    () => getOrderRouteInfo().orderCode
  );
  const [invoiceModalBooking, setInvoiceModalBooking] = useState<Booking | null>(null);

  // Listen to browser history (popstate) and hash changes
  useEffect(() => {
    const syncRoute = () => {
      if (isDashboardLocation()) {
        setCurrentView('dashboard');
      } else if (isCheckoutLocation()) {
        setCurrentView('checkout');
      } else {
        const orderInfo = getOrderRouteInfo();
        if (orderInfo.isOrderView) {
          setActiveOrderCode(orderInfo.orderCode);
          setCurrentView('order');
        } else {
          setCurrentView('public');
        }
      }
    };

    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const navigateToDashboard = () => {
    const targetPath = getAuthUser() ? '/dashboard/' : '/auth/login';
    const nextUrl = withCurrentQuery(targetPath);
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
    setCurrentView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToPublic = () => {
    const nextUrl = withCurrentQuery('/');
    if (`${window.location.pathname}${window.location.search}` !== nextUrl || window.location.hash) {
      window.history.pushState({}, '', nextUrl);
    }
    setCurrentView('public');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToCheckout = (pkg?: ServicePackage, step: 1 | 2 | 3 = 1) => {
    if (pkg) {
      setSelectedPkgForBooking(pkg);
      store.addToCart(pkg, 1);
    }
    setCheckoutInitialStep(step);
    if (window.location.hash !== '#checkout') {
      window.history.pushState({}, '', withCurrentQuery('#checkout'));
    }
    setIsCartDrawerOpen(false);
    setCurrentView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToOrderLookup = () => {
    setActiveOrderBooking(null);
    setActiveOrderCode('');
    if (window.location.hash !== '#cek-pesanan') {
      window.history.pushState({}, '', withCurrentQuery('#cek-pesanan'));
    }
    setIsCartDrawerOpen(false);
    setCurrentView('order');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToOrderDetail = (booking: Booking) => {
    const code = booking.soCode || booking.bookingCode;
    setActiveOrderBooking(booking);
    setActiveOrderCode(code);
    const targetHash = `#pesanan/${encodeURIComponent(code)}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState({}, '', withCurrentQuery(targetHash));
    }
    setCurrentView('order');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [selectedPkgForBooking, setSelectedPkgForBooking] = useState<ServicePackage | null>(null);
  const [selectedDateForBooking, setSelectedDateForBooking] = useState<string | undefined>(undefined);
  const [pricingDivisionFilter, setPricingDivisionFilter] = useState<string | undefined>(undefined);
  const [pricingCategoryFilter, setPricingCategoryFilter] = useState<string | undefined>(undefined);

  const handleSelectServiceHighlight = (serviceId: string) => {
    if (serviceId === 'decor-wedding') {
      setPricingDivisionFilter('decor');
      setPricingCategoryFilter('wedding');
    } else if (serviceId === 'decor-lamaran') {
      setPricingDivisionFilter('decor');
      setPricingCategoryFilter('engagement');
    } else if (serviceId === 'decor-syukuran') {
      setPricingDivisionFilter('decor');
      setPricingCategoryFilter('event');
    } else if (serviceId.startsWith('decor')) {
      setPricingDivisionFilter('decor');
      setPricingCategoryFilter('all');
    } else if (serviceId === 'event') {
      setPricingDivisionFilter('all');
      setPricingCategoryFilter('event');
    } else if (['wedding', 'engagement', 'graduation', 'photoshoot'].includes(serviceId)) {
      setPricingDivisionFilter('makeup');
      setPricingCategoryFilter(serviceId);
    } else {
      setPricingDivisionFilter('all');
      setPricingCategoryFilter('all');
    }
  };

  const handleOpenBooking = () => {
    setSelectedPkgForBooking(null);
    setSelectedDateForBooking(undefined);
    setIsBookingOpen(true);
  };

  const handleOpenBookingWithDate = (date: string) => {
    setSelectedDateForBooking(date);
    setIsBookingOpen(true);
  };

  const handleBookingCreated = (newBooking: Booking) => {
    return store.addBooking(newBooking);
  };

  const cartItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // IF DASHBOARD ROUTE (/dashboard/): Render Dedicated Full-Screen Dashboard Page
  if (currentView === 'dashboard') {
    return (
      <AdminDashboard
        isOpen={true}
        initialTab={getDashboardSubTab()}
        onNavigateToPublic={navigateToPublic}
        onClose={navigateToPublic}
        bookings={bookings}
        packages={packages}
        portfolio={portfolio}
        reviews={reviews}
        schedule={schedule}
        profile={profile}
        settings={settings}
        homepageConfig={homepageConfig}
        onUpdateBookingStatus={(id, status) => store.updateBookingStatus(id, status)}
        onAddReminderLog={(id, log) => store.addReminderLog(id, log)}
        onAddPackage={(pkg) => store.addPackage(pkg)}
        onUpdatePackage={(pkg) => store.updatePackage(pkg)}
        onDeletePackage={(id) => store.deletePackage(id)}
        onAddPortfolio={(item) => store.addPortfolio(item)}
        onDeletePortfolio={(id) => store.deletePortfolio(id)}
        onToggleReviewPublish={(id) => store.toggleReviewPublish(id)}
        onReplyReview={(id, reply) => store.replyReview(id, reply)}
        onDeleteReview={(id) => store.deleteReview(id)}
        onAddScheduleBlock={(block) => store.addScheduleBlock(block)}
        onRemoveScheduleBlock={(date) => store.removeScheduleBlock(date)}
        onUpdateProfile={(prof) => store.saveProfile(prof)}
        onUpdateSettings={(sett) => store.saveSettings(sett)}
        onUpdateHomepageConfig={(cfg) => store.saveHomepageConfig(cfg)}
        onResetHomepageConfig={() => store.resetHomepageConfig()}
        onSubmitReview={(newRev) => {
          return store.addReview({
            ...newRev,
            id: `rev-${Date.now()}`,
            createdAt: new Date().toISOString(),
            isPublished: true,
          });
        }}
        onOpenOrderTracking={(booking) => navigateToOrderDetail(booking)}
        onBookingCreated={(newBooking) => store.addBooking(newBooking)}
        onUpdateBooking={(updatedBooking) => store.updateBooking(updatedBooking)}
        cashAccounts={cashAccounts}
        paymentTransactions={paymentTransactions}
        onAddCashAccount={(acc) => store.addCashAccount(acc)}
        onUpdateCashAccount={(acc) => store.updateCashAccount(acc)}
        onDeleteCashAccount={(id) => store.deleteCashAccount(id)}
        onAddPaymentTransaction={(tx) => store.addPaymentTransaction(tx)}
        onDeletePaymentTransaction={(id) => store.deletePaymentTransaction(id)}
        promotions={promotions}
        onSavePromotions={(promos) => store.savePromotions(promos)}
        serviceCategories={serviceCategories}
        eventTypes={eventTypes}
        addons={addons}
        onSaveServiceCategories={(cats) => store.saveServiceCategories(cats)}
        onSaveEventTypes={(evts) => store.saveEventTypes(evts)}
        onSaveAddons={(items) => store.saveAddons(items)}
        expenses={expenses}
        onAddExpense={(exp) => store.addExpense(exp)}
        onUpdateExpense={(exp) => store.updateExpense(exp)}
        onDeleteExpense={(id) => store.deleteExpense(id)}
      />
    );
  }

  // Prevent flashing default photos/branding on refresh before server data arrives
  if (!isHydrated) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-800 flex flex-col">
        <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 border-b border-stone-200/70">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-stone-200/70 animate-pulse" />
              <div className="h-4 w-32 sm:w-40 rounded bg-stone-200/70 animate-pulse" />
            </div>
            <div className="hidden md:flex items-center gap-6">
              <div className="h-3 w-20 rounded bg-stone-200/60 animate-pulse" />
              <div className="h-3 w-16 rounded bg-stone-200/60 animate-pulse" />
              <div className="h-3 w-20 rounded bg-stone-200/60 animate-pulse" />
            </div>
            <div className="h-8 w-20 rounded-lg bg-stone-200/60 animate-pulse" />
          </div>
        </header>
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-10 lg:gap-14 items-center">
            <div className="order-2 lg:order-1 lg:col-span-7 space-y-4 sm:space-y-6">
              <div className="h-3 w-48 rounded bg-stone-200/60 animate-pulse" />
              <div className="space-y-2.5">
                <div className="h-9 sm:h-12 w-full rounded-lg bg-stone-200/70 animate-pulse" />
                <div className="h-9 sm:h-12 w-4/5 rounded-lg bg-stone-200/70 animate-pulse" />
              </div>
              <div className="space-y-2 max-w-xl">
                <div className="h-4 w-full rounded bg-stone-200/50 animate-pulse" />
                <div className="h-4 w-5/6 rounded bg-stone-200/50 animate-pulse" />
              </div>
              <div className="flex gap-2.5 pt-2">
                <div className="h-9 w-40 rounded-lg bg-stone-200/80 animate-pulse" />
                <div className="h-9 w-36 rounded-lg bg-stone-200/50 animate-pulse" />
              </div>
            </div>
            <div className="order-1 lg:order-2 lg:col-span-5">
              <div className="rounded-2xl border border-stone-200/70 bg-stone-200/50 aspect-4/3 sm:aspect-3/4 animate-pulse" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  // IF TENANT IS SUSPENDED: Show graceful suspension page for visitors & direct Super Admin access
  if (tenantSuspended) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-800 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-8 text-center shadow-xs space-y-5">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-semibold text-stone-900">
              {tenant.name || 'Bisnis'} Sedang Dinonaktifkan
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              Akses halaman reservasi untuk bisnis <span className="font-mono text-stone-800">{tenant.slug}</span> sementara tidak tersedia. Silakan hubungi pengelola bisnis atau administrator platform.
            </p>
          </div>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={navigateToDashboard}
              className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              Masuk Dashboard Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  // IF CHECKOUT ROUTE (#checkout or /checkout): Render E-Commerce Checkout Page
  if (currentView === 'checkout') {
    return (
      <>
        <CheckoutPage
          packages={packages}
          cartItems={cart}
          profile={profile}
          schedule={schedule}
          bookings={bookings}
          bookedSlots={bookedSlots}
          promotions={promotions}
          cashAccounts={cashAccounts}
          serviceCategories={serviceCategories}
          eventTypes={eventTypes}
          settings={settings}
          initialPackage={selectedPkgForBooking}
          initialStep={checkoutInitialStep}
          initialEventDate={selectedCatalogDate}
          onUpdateCartQuantity={(targetId, qty) => store.updateCartQuantity(targetId, qty)}
          onRemoveCartItem={(targetId) => store.removeFromCart(targetId)}
          onRemoveCartAddon={(targetId, addonId) => store.removeAddonFromCart(targetId, addonId)}
          onAddPackageToCart={(pkg) => store.addToCart(pkg, 1)}
          onClearCart={() => store.clearCart()}
          onNavigateHome={navigateToPublic}
          onBookingCreated={(newBooking) => store.addBooking(newBooking)}
          onOrderCompleted={(booking) => navigateToOrderDetail(booking)}
        />
        <InvoiceModal
          isOpen={Boolean(invoiceModalBooking)}
          onClose={() => setInvoiceModalBooking(null)}
          booking={invoiceModalBooking}
          profile={profile}
        />
      </>
    );
  }

  // IF ORDER TRACKING / DETAIL ROUTE (#cek-pesanan or #pesanan/:code)
  if (currentView === 'order') {
    return (
      <>
        <OrderTrackingPage
          profile={profile}
          packages={packages}
          cashAccounts={cashAccounts}
          recentOrders={recentOrders}
          serviceCategories={serviceCategories}
          initialBooking={activeOrderBooking}
          initialOrderCode={activeOrderCode}
          onNavigateHome={navigateToPublic}
          onOpenInvoiceModal={(booking) => setInvoiceModalBooking(booking)}
          onOrderUpdated={(updated) => setActiveOrderBooking(updated)}
        />
        <InvoiceModal
          isOpen={Boolean(invoiceModalBooking)}
          onClose={() => setInvoiceModalBooking(null)}
          booking={invoiceModalBooking}
          profile={profile}
        />
      </>
    );
  }

  // IF MAIN / BERANDA ROUTE (/): Render Salespage
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-800 font-sans flex flex-col selection:bg-stone-200 selection:text-stone-900">
      {/* 3-Zone Top Navigation */}
      <Navbar
        profile={profile}
        homepageConfig={homepageConfig}
        onOpenBooking={handleOpenBooking}
        onOpenCheckout={() => navigateToCheckout()}
        onOpenOrderTracker={navigateToOrderLookup}
        onOpenAdmin={navigateToDashboard}
        onNavigateHome={navigateToPublic}
      />

      <main className="flex-1">
        {/* 1. Hero */}
        {homepageConfig.hero.visible && (
          <Hero
            profile={profile}
            schedule={schedule}
            bookings={bookings}
            bookedSlots={bookedSlots}
            config={homepageConfig.hero}
            onOpenBooking={handleOpenBooking}
            onOpenBookingWithDate={handleOpenBookingWithDate}
          />
        )}

        {/* 2. Portofolio */}
        {homepageConfig.portfolio.visible && (
          <PortfolioSection
            portfolio={portfolio}
            config={homepageConfig.portfolio}
            serviceCategories={serviceCategories}
            eventTypes={eventTypes}
            onBookLook={() => {
              setIsBookingOpen(true);
            }}
          />
        )}

        {/* 3. Alasan Memilih Kami */}
        {homepageConfig.whyChooseUs.visible && (
          <WhyChooseUsSection config={homepageConfig.whyChooseUs} />
        )}

        {/* 4. Layanan Kami */}
        {homepageConfig.services.visible && (
          <ServicesSection
            config={homepageConfig.services}
            onSelectCategory={handleSelectServiceHighlight}
            onOpenBooking={handleOpenBooking}
          />
        )}

        {/* 5. Apa Kata Mereka (Ulasan & Testimoni) */}
        {homepageConfig.reviews.visible && (
          <ReviewsSection
            reviews={reviews}
            config={homepageConfig.reviews}
            eventTypes={eventTypes}
            onSubmitReview={(newRev) => {
              return store.addReview({
                ...newRev,
                id: `rev-${Date.now()}`,
                createdAt: new Date().toISOString(),
                isPublished: true,
              });
            }}
          />
        )}

        {/* 6. Harga dan Paket */}
        {homepageConfig.pricing.visible && (
          <PricingSection
            packages={packages}
            profile={profile}
            config={homepageConfig.pricing}
            serviceCategories={serviceCategories}
            eventTypes={eventTypes}
            addons={addons}
            cartItems={cart}
            schedule={schedule}
            bookings={bookings}
            bookedSlots={bookedSlots}
            selectedEventDate={selectedCatalogDate}
            onSelectEventDate={setSelectedCatalogDate}
            externalDivision={pricingDivisionFilter}
            externalCategory={pricingCategoryFilter}
            onAddToCart={(pkg, addons) => {
              store.setCartFromPackage(pkg, 1, addons || []);
              navigateToCheckout(pkg, 2);
            }}
          />
        )}

        {/* 7. Blog */}
        {homepageConfig.blog.visible && (
          <BlogSection
            config={homepageConfig.blog}
            artistName={profile.artistName}
          />
        )}

        {/* 8. FAQ */}
        {homepageConfig.faq.visible && (
          <FAQSection profile={profile} config={homepageConfig.faq} />
        )}
      </main>

      {/* 9. Boutique Studio Footer */}
      {homepageConfig.footer.visible && (
        <Footer
          profile={profile}
          config={homepageConfig.footer}
          homepageConfig={homepageConfig}
          onOpenAdmin={navigateToDashboard}
          onOpenBooking={handleOpenBooking}
          onOpenOrderTracker={navigateToOrderLookup}
        />
      )}

      {/* Compact Mobile Thumb-Zone Action Bar (md:hidden) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 md:hidden bg-[#FAF8F5]/95 backdrop-blur-md border-t border-stone-200/80 px-3 py-2 shadow-[0_-4px_16px_rgba(28,25,23,0.06)]">
        <div className="grid grid-cols-2 gap-2.5 max-w-md mx-auto">
          <a
            href={`https://wa.me/${profile.whatsappNumber}?text=${encodeURIComponent(
              `Halo ${profile.atelierName}, saya ingin konsultasi layanan dekorasi, tata rias & ketersediaan jadwal.`
            )}`}
            target="_blank"
            rel="noreferrer"
            className="min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] transition-transform"
          >
            <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Chat WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={handleOpenBooking}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] transition-transform shadow-xs"
          >
            <Sparkles className="w-4 h-4 shrink-0 text-amber-200" />
            <span>Konsultasi &amp; Reservasi</span>
          </button>
        </div>
      </div>

      {/* Slide-Over Cart Drawer */}
      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        items={cart}
        profile={profile}
        promotions={promotions}
        serviceCategories={serviceCategories}
        onUpdateQuantity={(targetId, qty) => store.updateCartQuantity(targetId, qty)}
        onRemoveItem={(targetId) => store.removeFromCart(targetId)}
        onRemoveAddon={(targetId, addonId) => store.removeAddonFromCart(targetId, addonId)}
        onProceedToCheckout={() => navigateToCheckout(undefined, 2)}
        onBrowsePackages={() => {
          const el = document.getElementById('paket-harga');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      {/* Multi-step Booking & WhatsApp/Fonnte Modal */}
      <BookingModal
        isOpen={isBookingOpen}
        onClose={() => setIsBookingOpen(false)}
        packages={packages}
        profile={profile}
        schedule={schedule}
        settings={settings}
        preSelectedPackage={selectedPkgForBooking}
        preSelectedDate={selectedDateForBooking}
        existingBookings={bookings}
        bookedSlots={bookedSlots}
        promotions={promotions}
        serviceCategories={serviceCategories}
        eventTypes={eventTypes}
        onBookingCreated={handleBookingCreated}
      />

      {/* Invoice & Faktur Modal */}
      <InvoiceModal
        isOpen={Boolean(invoiceModalBooking)}
        onClose={() => setInvoiceModalBooking(null)}
        booking={invoiceModalBooking}
        profile={profile}
        serviceCategories={serviceCategories}
      />

      {/* Live Booking Proof Notification Toast */}
      <LiveBookingToast
        proofs={liveBookingProofs}
        packages={packages}
        config={homepageConfig.liveSalesNotification}
        hidden={isBookingOpen || isCartDrawerOpen || Boolean(invoiceModalBooking)}
      />
    </div>
  );
}
