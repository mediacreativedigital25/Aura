import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, X } from 'lucide-react';

export type ConfirmVariant = 'danger' | 'warning' | 'primary';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

export type ToastVariant = 'success' | 'error' | 'info';

export interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

interface ToastItem {
  id: number;
  variant: ToastVariant;
  message: string;
}

const ConfirmContext = createContext<ConfirmFn | null>(null);
const ToastContext = createContext<ToastApi | null>(null);

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

const VARIANT_STYLES: Record<
  ConfirmVariant,
  {
    iconWrap: string;
    confirmBtn: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  danger: {
    iconWrap: 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]',
    confirmBtn:
      'bg-[#CF1322] hover:bg-[#A8071A] focus-visible:ring-[#CF1322]/30 text-white',
    Icon: AlertTriangle,
  },
  warning: {
    iconWrap: 'bg-[#FFFBE6] text-[#D48806] border-[#FFE58F]',
    confirmBtn:
      'bg-[#D48806] hover:bg-[#AD6800] focus-visible:ring-[#D48806]/30 text-white',
    Icon: AlertCircle,
  },
  primary: {
    iconWrap: 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]',
    confirmBtn:
      'bg-[#1677FF] hover:bg-[#0958D9] focus-visible:ring-[#1677FF]/30 text-white',
    Icon: CheckCircle2,
  },
};

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);
  const toastIdRef = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (variant: ToastVariant, message: string) => {
      const id = ++toastIdRef.current;
      setToasts((prev) => [...prev.slice(-2), { id, variant, message }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 3200);
    },
    [dismissToast]
  );

  const toastApi = React.useMemo<ToastApi>(
    () => ({
      success: (msg: string) => pushToast('success', msg),
      error: (msg: string) => pushToast('error', msg),
      info: (msg: string) => pushToast('info', msg),
    }),
    [pushToast]
  );

  const closeWith = useCallback((result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setPending(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setPending({ ...options, resolve });
    });
  }, []);

  useEffect(() => {
    if (!pending) return;

    const variant = pending.variant || 'danger';
    const focusTimer = window.setTimeout(() => {
      if (variant === 'danger') {
        cancelBtnRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWith(false);
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pending, closeWith]);

  const variant: ConfirmVariant = pending?.variant || 'danger';
  const style = VARIANT_STYLES[variant];
  const VariantIcon = style.Icon;

  return (
    <ConfirmContext.Provider value={confirm}>
      <ToastContext.Provider value={toastApi}>
        {children}

        {/* Subtle Floating Toast Alerts (Save / Delete feedback) */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            className="fixed top-4 right-4 z-[130] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none font-sans"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-lg text-xs animate-in fade-in slide-in-from-top-2 duration-150 ${
                  t.variant === 'success'
                    ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                    : t.variant === 'error'
                      ? 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
                      : 'bg-[#E6F4FF] border-[#91CAFF] text-[#0958D9]'
                }`}
              >
                {t.variant === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#389E0D]" />
                ) : t.variant === 'error' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#CF1322]" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#1677FF]" />
                )}
                <span className="flex-1 font-medium leading-snug">{t.message}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="p-0.5 rounded opacity-65 hover:opacity-100 transition-opacity shrink-0"
                  aria-label="Tutup notifikasi"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {pending && (
          <div
            className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-slate-900/55 backdrop-blur-xs"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby={pending.description ? 'confirm-dialog-desc' : undefined}
            onClick={() => closeWith(false)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-[#E6EBF1] shadow-2xl overflow-hidden font-sans"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-5 sm:p-6">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${style.iconWrap}`}
                  >
                    <VariantIcon className="w-5 h-5" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        id="confirm-dialog-title"
                        className="text-sm sm:text-base font-semibold text-[#262626] leading-snug tracking-tight"
                      >
                        {pending.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => closeWith(false)}
                        className="p-1 -mr-1 -mt-1 rounded-lg text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                        aria-label="Tutup dialog konfirmasi"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {pending.description && (
                      <p
                        id="confirm-dialog-desc"
                        className="text-xs sm:text-[13px] text-[#595959] leading-relaxed"
                      >
                        {pending.description}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-5 sm:px-6 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  ref={cancelBtnRef}
                  type="button"
                  onClick={() => closeWith(false)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-xl text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1677FF]/30"
                >
                  {pending.cancelLabel || 'Tidak'}
                </button>
                <button
                  ref={confirmBtnRef}
                  type="button"
                  onClick={() => closeWith(true)}
                  className={`w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 shadow-xs ${style.confirmBtn}`}
                >
                  {pending.confirmLabel || 'Ya'}
                </button>
              </div>
            </div>
          </div>
        )}
      </ToastContext.Provider>
    </ConfirmContext.Provider>
  );
};

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm harus digunakan di dalam <ConfirmProvider>.');
  }
  return ctx;
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast harus digunakan di dalam <ConfirmProvider>.');
  }
  return ctx;
}
