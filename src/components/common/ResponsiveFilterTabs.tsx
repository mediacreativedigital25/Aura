import React, { useEffect, useRef, useState, useCallback } from 'react';

export interface FilterTabOption {
  id: string;
  label: string;
}

interface ResponsiveFilterTabsProps {
  options: FilterTabOption[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  variant?: 'primary' | 'secondary';
  surface?: 'card' | 'muted';
  align?: 'start' | 'center' | 'end';
  activeStyle?: React.CSSProperties;
}

export const ResponsiveFilterTabs: React.FC<ResponsiveFilterTabsProps> = ({
  options,
  activeId,
  onChange,
  ariaLabel = 'Filter kategori',
  variant = 'primary',
  surface = 'card',
  align = 'center',
  activeStyle,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateScrollState());
      ro.observe(el);
    }
    window.addEventListener('resize', updateScrollState);
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateScrollState);
      if (ro) ro.disconnect();
    };
  }, [options.length, updateScrollState]);

  // Smoothly keep active tab visible horizontally on mobile without scrolling the page vertically
  useEffect(() => {
    const container = scrollerRef.current;
    const activeBtn = btnRefs.current[activeId];
    if (!container || !activeBtn) return;
    if (container.scrollWidth <= container.clientWidth + 4) return;

    const targetLeft =
      activeBtn.offsetLeft - container.clientWidth / 2 + activeBtn.offsetWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [activeId]);

  const trackBg =
    surface === 'card'
      ? variant === 'primary'
        ? 'bg-stone-100'
        : 'bg-stone-100/80'
      : variant === 'primary'
      ? 'bg-stone-200/80'
      : 'bg-stone-200/60';

  const fadeFrom = surface === 'card' ? 'from-stone-100' : 'from-stone-200';

  const desktopAlignClass =
    align === 'start'
      ? 'sm:justify-start sm:mr-auto'
      : align === 'end'
      ? 'sm:justify-end sm:ml-auto'
      : 'sm:justify-center sm:mx-auto';

  const activeDefaultCls =
    variant === 'primary'
      ? 'bg-stone-900 text-white font-semibold shadow-xs'
      : 'bg-white text-stone-900 font-semibold shadow-xs';

  const inactiveCls =
    variant === 'primary'
      ? 'text-stone-700 hover:text-stone-900 hover:bg-white/60 font-medium'
      : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 font-medium';

  return (
    <div className={`relative w-full sm:w-fit sm:max-w-full ${desktopAlignClass}`}>
      {/* Mobile-only left scroll fade hint */}
      {canScrollLeft && (
        <div
          aria-hidden="true"
          className={`sm:hidden pointer-events-none absolute left-0 top-0 bottom-0 w-7 rounded-l-xl bg-gradient-to-r ${fadeFrom} to-transparent z-10`}
        />
      )}

      {/* Mobile-only right scroll fade hint */}
      {canScrollRight && (
        <div
          aria-hidden="true"
          className={`sm:hidden pointer-events-none absolute right-0 top-0 bottom-0 w-8 rounded-r-xl bg-gradient-to-l ${fadeFrom} to-transparent z-10`}
        />
      )}

      <div
        ref={scrollerRef}
        role="tablist"
        aria-label={ariaLabel}
        className={`flex items-center flex-nowrap justify-start overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory gap-1 p-1 rounded-xl w-full sm:flex-wrap sm:overflow-visible sm:gap-1.5 sm:p-1.5 sm:w-fit sm:max-w-full ${desktopAlignClass} ${trackBg}`}
      >
        {options.map((tab) => {
          const isActive = activeId === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                btnRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              style={isActive && activeStyle ? activeStyle : undefined}
              className={`h-8 px-3 text-xs rounded-md transition-all duration-150 whitespace-nowrap shrink-0 snap-start active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400 ${
                isActive ? activeDefaultCls : inactiveCls
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
