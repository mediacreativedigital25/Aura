import React from 'react';
import { Calendar, Search, X, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';

export type PageSizeOption = 10 | 25 | 50 | 'all';

export interface AdminFilterToolbarProps {
  /** Optional date range label (default: "Rentang Tanggal") */
  dateLabel?: string;
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (value: string) => void;
  onDateToChange?: (value: string) => void;
  showDateRange?: boolean;

  /** Search input */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;

  /** Additional filter dropdowns (use ADMIN_SELECT_CLS for visual uniformity) */
  filters?: React.ReactNode;

  /** Page size control ("Tampilkan 10 / 25 / 50 / Semua") */
  pageSize?: PageSizeOption;
  onPageSizeChange?: (size: PageSizeOption) => void;

  /** Reset handler shown whenever any filter is active */
  hasActiveFilters?: boolean;
  onReset?: () => void;

  /** Optional primary/secondary action buttons displayed cleanly below the filter card */
  actions?: React.ReactNode;
  /** Optional right-side secondary controls or count badge on the action strip */
  actionsRight?: React.ReactNode;
  /** Hide toolbar when printing */
  hideOnPrint?: boolean;
  /** Custom wrapper class */
  className?: string;
}

export const ADMIN_SELECT_CLS =
  'h-9 px-3 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg text-xs font-medium text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/12 transition-colors cursor-pointer';

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getMonthRangeIso(): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const lastDay = new Date(y, m + 1, 0).getDate();
  return {
    from: `${y}-${String(m + 1).padStart(2, '0')}-01`,
    to: `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function matchesDateRange(
  rawDate: string | undefined,
  from?: string,
  to?: string
): boolean {
  if (!from && !to) return true;
  if (!rawDate) return false;
  const normalized = rawDate.slice(0, 10);
  if (from && normalized < from) return false;
  if (to && normalized > to) return false;
  return true;
}

export function paginateList<T>(
  items: T[],
  pageSize: PageSizeOption,
  page: number
): { pagedItems: T[]; totalPages: number; currentPage: number; startIdx: number; endIdx: number } {
  const total = items.length;
  if (pageSize === 'all' || total === 0) {
    return {
      pagedItems: items,
      totalPages: 1,
      currentPage: 1,
      startIdx: total === 0 ? 0 : 1,
      endIdx: total,
    };
  }
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * pageSize;
  const pagedItems = items.slice(start, start + pageSize);
  return {
    pagedItems,
    totalPages,
    currentPage,
    startIdx: start + 1,
    endIdx: start + pagedItems.length,
  };
}

export const AdminFilterToolbar: React.FC<AdminFilterToolbarProps> = ({
  dateLabel = 'Rentang Tanggal',
  dateFrom = '',
  dateTo = '',
  onDateFromChange,
  onDateToChange,
  showDateRange = false,
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  filters,
  pageSize,
  onPageSizeChange,
  hasActiveFilters,
  onReset,
  actions,
  actionsRight,
  hideOnPrint = true,
  className = '',
}) => {
  const computedHasFilters =
    hasActiveFilters !== undefined
      ? hasActiveFilters
      : Boolean(dateFrom || dateTo || (searchValue && searchValue.trim()));

  const hasDateControls = showDateRange && onDateFromChange && onDateToChange;
  const hasSearchOrFilterRow = Boolean(onSearchChange || filters || onPageSizeChange);
  const hasActionStrip = Boolean(actions || actionsRight);

  const handleQuickToday = () => {
    const today = getTodayIso();
    onDateFromChange?.(today);
    onDateToChange?.(today);
  };

  const handleQuickMonth = () => {
    const { from, to } = getMonthRangeIso();
    onDateFromChange?.(from);
    onDateToChange?.(to);
  };

  const todayIso = getTodayIso();
  const monthRange = getMonthRangeIso();
  const isTodayActive = dateFrom === todayIso && dateTo === todayIso;
  const isMonthActive = dateFrom === monthRange.from && dateTo === monthRange.to;

  return (
    <div className={`space-y-3 ${hideOnPrint ? 'print:hidden' : ''} ${className}`}>
      {(hasDateControls || hasSearchOrFilterRow) && (
        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_4px_rgba(0,0,0,0.03)] p-3.5 sm:p-4 space-y-3">
          {/* Row 1: Date Range Bar */}
          {hasDateControls && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#595959] mr-0.5 shrink-0">
                  <Calendar className="w-3.5 h-3.5 text-[#8C8C8C]" />
                  <span>{dateLabel}</span>
                </div>

                <div className="inline-flex items-center h-9 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] focus-within:bg-white focus-within:border-[#1677FF] focus-within:ring-2 focus-within:ring-[#1677FF]/12 transition-all overflow-hidden">
                  <span className="pl-2.5 pr-1 text-[11px] font-medium text-[#8C8C8C] select-none shrink-0">
                    Dari
                  </span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => onDateFromChange(e.target.value)}
                    aria-label={`${dateLabel} mulai`}
                    className="h-full px-1.5 bg-transparent text-xs text-[#262626] tabular-nums focus:outline-none w-[126px]"
                  />
                  <span className="px-1.5 text-[#BFBFBF] text-xs select-none" aria-hidden="true">
                    –
                  </span>
                  <span className="pl-1 pr-1 text-[11px] font-medium text-[#8C8C8C] select-none shrink-0">
                    Sampai
                  </span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => onDateToChange(e.target.value)}
                    aria-label={`${dateLabel} sampai`}
                    className="h-full pr-2.5 pl-1.5 bg-transparent text-xs text-[#262626] tabular-nums focus:outline-none w-[126px]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleQuickToday}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    isTodayActive
                      ? 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]'
                      : 'bg-white text-[#595959] border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={handleQuickMonth}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    isMonthActive
                      ? 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]'
                      : 'bg-white text-[#595959] border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
                  }`}
                >
                  Bulan Ini
                </button>
                {computedHasFilters && onReset && (
                  <button
                    type="button"
                    onClick={onReset}
                    className="h-8 px-2.5 rounded-lg text-[11px] font-medium text-[#CF1322] bg-[#FFF1F0] hover:bg-[#FFCCC7]/60 border border-[#FFA39E] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Row 2: Search + Filters + Page Size */}
          {hasSearchOrFilterRow && (
            <div
              className={`flex flex-col md:flex-row md:items-center gap-2.5 ${
                hasDateControls ? 'pt-3 border-t border-[#F0F0F0]' : ''
              }`}
            >
              {onSearchChange && (
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchValue}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full h-9 pl-9 pr-8 bg-[#FAFAFA] hover:bg-white focus:bg-white border border-[#E6EBF1] focus:border-[#1677FF] rounded-lg text-xs text-[#262626] placeholder:text-[#BFBFBF] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/12 transition-all"
                  />
                  {searchValue && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      aria-label="Hapus pencarian"
                      className="w-6 h-6 rounded-md flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F0F0F0] absolute right-1.5 top-1/2 -translate-y-1/2 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {(filters || onPageSizeChange || (!hasDateControls && computedHasFilters && onReset)) && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {filters}
                  {onPageSizeChange && pageSize !== undefined && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#595959] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg h-9 px-2.5 transition-colors">
                      <span className="text-[11px] font-medium text-[#8C8C8C] whitespace-nowrap">
                        Tampilkan
                      </span>
                      <select
                        value={String(pageSize)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          onPageSizeChange(raw === 'all' ? 'all' : (Number(raw) as PageSizeOption));
                        }}
                        aria-label="Jumlah data per halaman"
                        className="bg-transparent text-xs font-semibold text-[#262626] focus:outline-none cursor-pointer pr-0.5 tabular-nums"
                      >
                        <option value="10">10</option>
                        <option value="25">25</option>
                        <option value="50">50</option>
                        <option value="all">Semua</option>
                      </select>
                    </label>
                  )}
                  {!hasDateControls && computedHasFilters && onReset && (
                    <button
                      type="button"
                      onClick={onReset}
                      className="h-9 px-2.5 rounded-lg text-[11px] font-medium text-[#CF1322] bg-[#FFF1F0] hover:bg-[#FFCCC7]/60 border border-[#FFA39E] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Action Row (Left: Primary CTA, Right: Result count / secondary buttons) */}
      {hasActionStrip && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
          {actionsRight && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C8C8C]">
              {actionsRight}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface AdminPaginationFooterProps {
  totalItems: number;
  startIdx: number;
  endIdx: number;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export const AdminPaginationFooter: React.FC<AdminPaginationFooterProps> = ({
  totalItems,
  startIdx,
  endIdx,
  currentPage,
  totalPages,
  onPageChange,
}) => {
  if (totalItems === 0) return null;
  return (
    <div className="px-4 py-3 bg-[#FAFAFA] border-t border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs print:hidden">
      <span className="text-[#8C8C8C] tabular-nums">
        Menampilkan <strong className="text-[#262626]">{startIdx}–{endIdx}</strong> dari{' '}
        <strong className="text-[#262626]">{totalItems}</strong> data
      </span>
      {totalPages > 1 && (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="h-7 w-7 rounded-md border border-[#E6EBF1] bg-white hover:border-[#1677FF] hover:text-[#1677FF] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-[#595959] transition-colors"
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2.5 text-[11px] font-medium text-[#595959] tabular-nums">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            className="h-7 w-7 rounded-md border border-[#E6EBF1] bg-white hover:border-[#1677FF] hover:text-[#1677FF] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center text-[#595959] transition-colors"
            aria-label="Halaman berikutnya"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
