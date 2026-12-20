import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Receipt,
  FileText,
  RefreshCw,
  CheckCircle2,
  X,
  Ban,
} from 'lucide-react';
import {
  AdminNotificationItem,
  fetchAdminNotifications,
} from '../../lib/store';

interface NotificationBellProps {
  authToken: string | null;
  activeTenantId?: string;
  onNavigateTab: (tab: 'payment-receive' | 'sales-order' | 'approvals') => void;
  onSyncStore: () => void;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hari lalu`;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  authToken,
  activeTenantId,
  onNavigateTab,
  onSyncStore,
}) => {
  const [open, setOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [items, setItems] = useState<AdminNotificationItem[]>([]);
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);
  const [pendingBookingsCount, setPendingBookingsCount] = useState(0);
  const [pendingCancellationsCount, setPendingCancellationsCount] = useState(0);
  const [liveToast, setLiveToast] = useState<AdminNotificationItem | null>(null);

  const lastSignatureRef = useRef<string | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);
  const onSyncStoreRef = useRef(onSyncStore);
  onSyncStoreRef.current = onSyncStore;

  const totalUnread = pendingPaymentsCount + pendingBookingsCount + pendingCancellationsCount;

  const poll = useCallback(
    async (manual = false) => {
      if (!authToken) return;
      if (manual) setIsLoading(true);
      try {
        const data = await fetchAdminNotifications(authToken);
        if (!data) return;

        const prevSig = lastSignatureRef.current;
        const isFirstLoad = prevSig === null;

        setItems(data.items);
        setPendingPaymentsCount(data.pendingPaymentsCount);
        setPendingBookingsCount(data.pendingBookingsCount);
        setPendingCancellationsCount(data.pendingCancellationsCount || 0);

        if (!isFirstLoad && data.latestSignature !== prevSig) {
          // Data changed on server: immediately sync dashboard store without refresh!
          onSyncStoreRef.current();

          // Find newest unseen item to display in-app toast
          const newestUnseen = data.items.find((it) => !knownIdsRef.current.has(it.id));
          if (newestUnseen) {
            setLiveToast(newestUnseen);
            if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
            toastTimerRef.current = window.setTimeout(() => {
              setLiveToast(null);
            }, 6500);
          }
        }

        lastSignatureRef.current = data.latestSignature;
        knownIdsRef.current = new Set(data.items.map((it) => it.id));
      } finally {
        if (manual) setIsLoading(false);
      }
    },
    [authToken]
  );

  // Reset tracking when tenant switches
  useEffect(() => {
    lastSignatureRef.current = null;
    knownIdsRef.current = new Set();
    setLiveToast(null);
    void poll(false);
  }, [activeTenantId, authToken, poll]);

  // Background polling every 10s (paused when tab is hidden)
  useEffect(() => {
    if (!authToken) return;
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void poll(false);
      }
    }, 10000);

    const handleVisibility = () => {
      if (!document.hidden) void poll(false);
    };
    const handleFocus = () => void poll(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [authToken, poll]);

  const handleOpenItem = (item: AdminNotificationItem) => {
    setOpen(false);
    setLiveToast(null);
    onSyncStore();
    onNavigateTab(item.targetTab);
  };

  return (
    <>
      <div className="relative shrink-0">
        <button
          type="button"
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) void poll(true);
          }}
          className="relative flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1677FF]/25"
          aria-expanded={open}
          aria-label="Notifikasi Pesanan dan Pembayaran"
          title="Notifikasi Realtime"
        >
          <Bell className="w-[18px] h-[18px]" />
          {totalUnread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#CF1322] text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          )}
        </button>

        {open && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setOpen(false)}
            />
            <div className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-auto sm:mt-2 w-[calc(100vw-1.5rem)] sm:w-96 max-w-sm bg-white rounded-xl shadow-xl border border-[#E6EBF1] overflow-hidden z-40 text-xs">
              <div className="px-4 py-3 border-b border-[#F0F0F0] flex items-center justify-between gap-2 bg-[#FAFAFA]">
                <div>
                  <h4 className="font-semibold text-[#262626] text-xs">
                    Notifikasi Masuk
                  </h4>
                  <p className="text-[10.5px] text-[#8C8C8C] mt-0.5">
                    {totalUnread > 0
                      ? [
                          `${pendingPaymentsCount} bukti pending`,
                          `${pendingBookingsCount} SO baru`,
                          pendingCancellationsCount > 0 ? `${pendingCancellationsCount} approval batal` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : 'Diperbarui otomatis tanpa refresh'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void poll(true)}
                  disabled={isLoading}
                  className="p-1.5 rounded-lg text-[#595959] hover:text-[#1677FF] hover:bg-white border border-transparent hover:border-[#E6EBF1] transition-colors disabled:opacity-50"
                  title="Segarkan notifikasi"
                  aria-label="Segarkan notifikasi"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[#F5F5F5]">
                {items.length === 0 ? (
                  <div className="px-4 py-8 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-[#F6FFED] border border-[#B7EB8F] text-[#389E0D] flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-medium text-[#262626]">
                      Semua notifikasi sudah ditangani
                    </p>
                    <p className="text-[11px] text-[#8C8C8C]">
                      Pesanan &amp; bukti transfer baru akan muncul otomatis di sini.
                    </p>
                  </div>
                ) : (
                  items.map((item) => {
                    const isPayment = item.type === 'payment_pending';
                    const isCancel = item.type === 'cancellation_pending';
                    return (
                      <button
                        key={`${item.type}-${item.id}`}
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        className="w-full text-left px-4 py-3 hover:bg-[#F5F9FF] transition-colors flex items-start gap-3"
                      >
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                            isCancel
                              ? 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
                              : isPayment
                              ? 'bg-[#FFFBE6] border-[#FFE58F] text-[#D48806]'
                              : 'bg-[#E6F4FF] border-[#91CAFF] text-[#1677FF]'
                          }`}
                        >
                          {isCancel ? (
                            <Ban className="w-4 h-4" />
                          ) : isPayment ? (
                            <Receipt className="w-4 h-4" />
                          ) : (
                            <FileText className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-[#262626] leading-snug truncate">
                              {item.title}
                            </span>
                            <span className="text-[10px] text-[#8C8C8C] whitespace-nowrap shrink-0">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#595959] leading-snug line-clamp-2">
                            {item.subtitle}
                          </p>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            {item.refCode && (
                              <span className="text-[10px] font-mono text-[#8C8C8C]">
                                Ref: {item.refCode}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-semibold ${
                                isCancel ? 'text-[#CF1322]' : 'text-[#1677FF]'
                              }`}
                            >
                              {isCancel
                                ? 'Tinjau Approval →'
                                : isPayment
                                ? 'Tinjau & Approve →'
                                : 'Buka Sales Order →'}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {(pendingPaymentsCount > 0 || pendingBookingsCount > 0 || pendingCancellationsCount > 0) && (
                <div className="px-3 py-2 bg-[#FAFAFA] border-t border-[#F0F0F0] flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onSyncStore();
                      onNavigateTab('payment-receive');
                    }}
                    className="flex-1 min-w-[120px] py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF] text-[#595959] font-medium text-[11px] transition-colors"
                  >
                    Pembayaran ({pendingPaymentsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onSyncStore();
                      onNavigateTab('sales-order');
                    }}
                    className="flex-1 min-w-[120px] py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF] text-[#595959] font-medium text-[11px] transition-colors"
                  >
                    Sales Order ({pendingBookingsCount})
                  </button>
                  {pendingCancellationsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onSyncStore();
                        onNavigateTab('approvals');
                      }}
                      className="w-full py-1.5 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] hover:bg-[#FFCCC7] text-[#CF1322] font-semibold text-[11px] transition-colors"
                    >
                      Menu Approval Pembatalan ({pendingCancellationsCount})
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Subtle Realtime Toast when new payment proof / SO / cancel approval arrives */}
      {liveToast && (
        <div
          className={`fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-[110] bg-white border rounded-xl shadow-2xl p-3.5 flex items-start gap-3 text-xs ${
            liveToast.type === 'cancellation_pending' ? 'border-[#FFA39E]' : 'border-[#91CAFF]'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
              liveToast.type === 'cancellation_pending'
                ? 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
                : liveToast.type === 'payment_pending'
                ? 'bg-[#FFFBE6] border-[#FFE58F] text-[#D48806]'
                : 'bg-[#E6F4FF] border-[#91CAFF] text-[#1677FF]'
            }`}
          >
            {liveToast.type === 'cancellation_pending' ? (
              <Ban className="w-4 h-4" />
            ) : liveToast.type === 'payment_pending' ? (
              <Receipt className="w-4 h-4" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider block ${
                liveToast.type === 'cancellation_pending' ? 'text-[#CF1322]' : 'text-[#1677FF]'
              }`}
            >
              {liveToast.type === 'cancellation_pending'
                ? 'Approval Pembatalan'
                : 'Pemberitahuan Baru'}
            </span>
            <p className="font-semibold text-[#262626] truncate">{liveToast.title}</p>
            <p className="text-[11px] text-[#595959] line-clamp-2">{liveToast.subtitle}</p>
            <button
              type="button"
              onClick={() => handleOpenItem(liveToast)}
              className={`mt-1 inline-flex items-center text-[11px] font-semibold hover:underline ${
                liveToast.type === 'cancellation_pending' ? 'text-[#CF1322]' : 'text-[#1677FF]'
              }`}
            >
              {liveToast.type === 'cancellation_pending'
                ? 'Buka Menu Approval →'
                : liveToast.type === 'payment_pending'
                ? 'Buka Terima Pembayaran →'
                : 'Buka Sales Order →'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            className="p-1 -mr-1 -mt-1 rounded-lg text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] shrink-0"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
