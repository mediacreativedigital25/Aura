import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AuthUser,
  BillingCycle,
  GlobalServiceItem,
  PlatformBillingConfig,
  SubscriptionContractSignature,
  SubscriptionOrderStatus,
  SubscriptionPaymentRecord,
  TenantRecord,
  TenantSubscriptionOrder,
} from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { DigitalSignaturePad } from '../common/DigitalSignaturePad';
import { useConfirm, useToast } from '../common/ConfirmDialog';
import {
  CreditCard,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  Calendar,
  Building2,
  Star,
  Sparkles,
  Check,
  X,
  Upload,
  Copy,
  Clock,
  XCircle,
  Landmark,
  Receipt,
  Eye,
  QrCode,
  ArrowLeft,
  ArrowRight,
  FileText,
  History,
  Printer,
  ShieldCheck,
  AlertTriangle,
  PenTool,
  Lock,
  Link2,
  Archive,
} from 'lucide-react';

export type TenantSubscriptionSection = 'active' | 'packages' | 'bills' | 'history' | 'contract';

interface TenantSubscriptionMetaInfo {
  serviceId?: string;
  serviceName?: string;
  plan?: string;
  billingCycle?: BillingCycle;
  durationCount?: number;
  subscriptionStatus?: 'active' | 'trial' | 'trial_expired';
  trialEndsAt?: string;
  paidAmount?: number;
  remainingAmount?: number;
  totalAmount?: number;
  activeOrderId?: string;
  price?: number;
  subscribedAt?: string;
  expiresAt?: string;
}

interface TenantSubscriptionPanelProps {
  authToken: string;
  currentUser: AuthUser;
  activeTenantId?: string;
  section?: TenantSubscriptionSection;
  onNavigateSection?: (section: TenantSubscriptionSection) => void;
  onSubscribed?: (updatedTenant: TenantRecord) => void;
}

type WizardStep = 'catalog' | 'checkout' | 'payment' | 'confirmation';
type PaymentPlanChoice = 'dp' | 'full';

const ORDER_STATUS_BADGES: Record<
  SubscriptionOrderStatus,
  { label: string; className: string }
> = {
  pending_payment: {
    label: 'Menunggu Pembayaran',
    className: 'bg-[#FFFBE6] text-[#AD6800] border-[#FFE58F]',
  },
  waiting_confirmation: {
    label: 'Menunggu Konfirmasi Admin',
    className: 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]',
  },
  trial_active: {
    label: 'Trial Aktif (Menunggu Pelunasan)',
    className: 'bg-[#F9F0FF] text-[#722ED1] border-[#D3ADF7]',
  },
  confirmed: {
    label: 'Aktif & Lunas',
    className: 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]',
  },
  rejected: {
    label: 'Ditolak (Kirim Ulang)',
    className: 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]',
  },
};

const METHOD_LABELS: Record<TenantSubscriptionOrder['paymentMethod'], string> = {
  transfer_bank: 'Transfer Bank',
  qris: 'QRIS',
  virtual_account: 'Virtual Account',
};

const STAGE_LABELS: Record<'dp' | 'pelunasan' | 'full', string> = {
  dp: 'Down Payment (DP)',
  pelunasan: 'Pelunasan',
  full: 'Bayar Lunas 100%',
};

function formatDateId(iso?: string): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.split('T')[0] || iso;
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getCycleUnitLabel(cycle: BillingCycle): string {
  return cycle === 'yearly' ? 'tahun' : 'bulan';
}

function getMinDuration(plan: GlobalServiceItem, cycle?: BillingCycle): number {
  const effectiveCycle = cycle || plan.billingCycle;
  if (effectiveCycle === 'yearly') {
    if (typeof plan.yearlyMinDuration === 'number' && plan.yearlyMinDuration >= 1) {
      return Math.floor(plan.yearlyMinDuration);
    }
    if (plan.billingCycle === 'yearly' && typeof plan.minDuration === 'number' && plan.minDuration >= 1) {
      return Math.floor(plan.minDuration);
    }
    return 1;
  }
  if (plan.billingCycle === 'monthly' && typeof plan.minDuration === 'number' && plan.minDuration >= 1) {
    return Math.floor(plan.minDuration);
  }
  return 6;
}

function getPlanPricingBreakdown(plan: GlobalServiceItem) {
  const monthlyPrice =
    typeof plan.monthlyPrice === 'number' && plan.monthlyPrice > 0
      ? Math.round(plan.monthlyPrice)
      : plan.billingCycle === 'monthly'
      ? Math.round(plan.defaultPrice || 0)
      : 0;
  const yearlyPrice =
    typeof plan.yearlyPrice === 'number' && plan.yearlyPrice > 0
      ? Math.round(plan.yearlyPrice)
      : plan.billingCycle === 'yearly'
      ? Math.round(plan.defaultPrice || 0)
      : 0;
  const monthlyMin = getMinDuration(plan, 'monthly');
  const yearlyMin = getMinDuration(plan, 'yearly');
  const hasDualPricing = monthlyPrice > 0 && yearlyPrice > 0;
  const annualizedMonthly = monthlyPrice * 12;
  const savingsAmount = hasDualPricing ? Math.max(0, annualizedMonthly - yearlyPrice) : 0;
  const savingsPercent =
    hasDualPricing && annualizedMonthly > 0
      ? Math.round((savingsAmount / annualizedMonthly) * 100)
      : 0;
  const equivalentPerMonth = yearlyPrice > 0 ? Math.round(yearlyPrice / 12) : 0;

  return {
    monthlyPrice,
    yearlyPrice,
    monthlyMin,
    yearlyMin,
    hasDualPricing,
    annualizedMonthly,
    savingsAmount,
    savingsPercent,
    equivalentPerMonth,
  };
}

function getOrderDueAmount(order: TenantSubscriptionOrder, defaultDpPercentage = 30): number {
  const paid = order.paidAmount || 0;
  if (order.status === 'trial_active' || paid > 0) {
    return order.remainingAmount ?? Math.max(0, order.amount - paid);
  }
  if (order.paymentPlan === 'dp') {
    return order.dpAmount ?? Math.round((order.amount * defaultDpPercentage) / 100);
  }
  return order.amount;
}

function getRemainingDaysInfo(iso?: string): {
  daysLeft: number | null;
  label: string;
  isSoon: boolean;
  isExpired: boolean;
} {
  if (!iso) {
    return { daysLeft: null, label: 'Belum dijadwalkan', isSoon: false, isExpired: false };
  }
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return { daysLeft: null, label: '-', isSoon: false, isExpired: false };
  }
  const diffMs = target.getTime() - Date.now();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) {
    return {
      daysLeft,
      label: `Berakhir ${Math.abs(daysLeft)} hari lalu`,
      isSoon: false,
      isExpired: true,
    };
  }
  if (daysLeft === 0) {
    return { daysLeft: 0, label: 'Berakhir hari ini', isSoon: true, isExpired: false };
  }
  return {
    daysLeft,
    label: `Sisa ${daysLeft} hari lagi`,
    isSoon: daysLeft <= 14,
    isExpired: false,
  };
}

export const TenantSubscriptionPanel: React.FC<TenantSubscriptionPanelProps> = ({
  authToken,
  currentUser,
  activeTenantId,
  section = 'active',
  onNavigateSection,
  onSubscribed,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [services, setServices] = useState<GlobalServiceItem[]>([]);
  const [currentTenant, setCurrentTenant] = useState<TenantRecord | null>(null);
  const [subMeta, setSubMeta] = useState<TenantSubscriptionMetaInfo | null>(null);
  const [tenantOrders, setTenantOrders] = useState<TenantSubscriptionOrder[]>([]);
  const [platformBilling, setPlatformBilling] = useState<PlatformBillingConfig>({
    bankName: 'Bank BCA',
    accountNumber: '8800123456',
    accountHolder: 'PT Aura Atelier Platform',
    qrisNote: '',
    whatsappContact: '',
    dpPercentage: 30,
    trialDays: 3,
  });

  const [cycleFilter, setCycleFilter] = useState<'all' | BillingCycle>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);

  // Full-page 4-step wizard state (Zero Popups)
  const [wizardStep, setWizardStep] = useState<WizardStep>('catalog');
  const [selectedPlan, setSelectedPlan] = useState<GlobalServiceItem | null>(null);
  const [selectedBillingCycle, setSelectedBillingCycle] = useState<BillingCycle>('monthly');
  const [cardCycleChoice, setCardCycleChoice] = useState<Record<string, BillingCycle>>({});
  const [durationCount, setDurationCount] = useState<number>(6);
  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState<PaymentPlanChoice>('dp');
  const [activeOrderForWizard, setActiveOrderForWizard] =
    useState<TenantSubscriptionOrder | null>(null);

  // Payment form state
  const [paymentMethod, setPaymentMethod] =
    useState<TenantSubscriptionOrder['paymentMethod']>('transfer_bank');
  const [paymentBankName, setPaymentBankName] = useState('');
  const [paymentSenderName, setPaymentSenderName] = useState('');
  const [paymentReceiptUrl, setPaymentReceiptUrl] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showInlineQris, setShowInlineQris] = useState(false);

  // Inline viewer state for History/Bills/Contract (Zero Popups)
  const [expandedReceiptId, setExpandedReceiptId] = useState<string | null>(null);
  const [selectedContractOrderId, setSelectedContractOrderId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('orderId') || '';
  });
  const [contractViewMode, setContractViewMode] = useState<'auto' | 'archive' | 'detail'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('orderId') || params.get('mode') === 'sign' || params.get('contract')) {
        return 'detail';
      }
    }
    return 'auto';
  });
  const [activeContractKey, setActiveContractKey] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const oid = params.get('orderId');
      if (oid) return `order:${oid}`;
      const cKey = params.get('contract');
      if (cKey) return cKey;
    }
    return null;
  });
  const [copiedOwnerLinkKey, setCopiedOwnerLinkKey] = useState<string | null>(null);
  const [contractMeta, setContractMeta] = useState<SubscriptionContractSignature | null>(null);
  const [contractOwnerName, setContractOwnerName] = useState('');
  const [contractBusinessName, setContractBusinessName] = useState('');
  const [contractBusinessField, setContractBusinessField] = useState(
    'Wedding Decoration & Make Up Artist'
  );
  const [contractWhatsapp, setContractWhatsapp] = useState('');
  const [contractSignatureDraft, setContractSignatureDraft] = useState('');
  const [isEditingSignature, setIsEditingSignature] = useState(false);
  const [isSigningContract, setIsSigningContract] = useState(false);
  const [contractBanner, setContractBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const preserveWizardOnSectionChangeRef = React.useRef(false);
  const onSubscribedRef = React.useRef(onSubscribed);
  useEffect(() => {
    onSubscribedRef.current = onSubscribed;
  }, [onSubscribed]);

  const dpPercentage =
    typeof platformBilling.dpPercentage === 'number' &&
    platformBilling.dpPercentage >= 1 &&
    platformBilling.dpPercentage <= 99
      ? Math.round(platformBilling.dpPercentage)
      : 30;
  const trialDays =
    typeof platformBilling.trialDays === 'number' && platformBilling.trialDays >= 1
      ? Math.round(platformBilling.trialDays)
      : 3;

  const canCheckout = currentUser.role === 'Super Admin' || currentUser.role === 'Owner';

  const loadSubscriptionData = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/platform/services', {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal memuat layanan langganan dari server.'),
        });
        return;
      }
      const list = Array.isArray(data?.services) ? (data.services as GlobalServiceItem[]) : [];
      setServices(list.filter((s) => s.isActive));
      if (data?.currentTenant) {
        const tenantData = data.currentTenant as TenantRecord;
        setCurrentTenant(tenantData);
        if (onSubscribedRef.current) onSubscribedRef.current(tenantData);
      }
      setSubMeta(
        data?.subscriptionMeta && typeof data.subscriptionMeta === 'object'
          ? (data.subscriptionMeta as TenantSubscriptionMetaInfo)
          : null
      );
      const ordersList = Array.isArray(data?.tenantOrders)
        ? (data.tenantOrders as TenantSubscriptionOrder[])
        : [];
      setTenantOrders(ordersList);
      setPlatformBilling({
        bankName: String(data.platformBilling?.bankName || 'Bank BCA'),
        accountNumber: String(data.platformBilling?.accountNumber || ''),
        accountHolder: String(data.platformBilling?.accountHolder || ''),
        qrisImageUrl: data.platformBilling?.qrisImageUrl || undefined,
        qrisNote: data.platformBilling?.qrisNote || undefined,
        whatsappContact: data.platformBilling?.whatsappContact || undefined,
        dpPercentage:
          typeof data.platformBilling?.dpPercentage === 'number'
            ? data.platformBilling.dpPercentage
            : 30,
        trialDays:
          typeof data.platformBilling?.trialDays === 'number'
            ? data.platformBilling.trialDays
            : 3,
        providerName: data.platformBilling?.providerName || 'MEDIA CREATIVE DIGITAL',
        providerTagline:
          data.platformBilling?.providerTagline || 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT',
        providerSignatureDataUrl: data.platformBilling?.providerSignatureDataUrl || undefined,
      });
      setContractMeta(
        data?.contractMeta && typeof data.contractMeta === 'object'
          ? (data.contractMeta as SubscriptionContractSignature)
          : null
      );
    } catch {
      setBanner({
        type: 'err',
        text: 'Gagal menghubungi server untuk memuat data langganan.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken, activeTenantId]);

  useEffect(() => {
    loadSubscriptionData();
  }, [loadSubscriptionData]);

  // Reset wizard when switching between sidebar sections cleanly (unless explicitly jumping into packages wizard)
  useEffect(() => {
    if (preserveWizardOnSectionChangeRef.current) {
      preserveWizardOnSectionChangeRef.current = false;
      return;
    }
    setWizardStep('catalog');
    setSelectedPlan(null);
    setActiveOrderForWizard(null);
    setUploadNotice(null);
    setShowInlineQris(false);
    setExpandedReceiptId(null);
    setIsEditingSignature(false);
    setContractBanner(null);
  }, [section]);

  const resetPaymentForm = (existingOrder?: TenantSubscriptionOrder) => {
    setPaymentMethod(existingOrder?.paymentMethod || 'transfer_bank');
    setPaymentBankName('');
    setPaymentSenderName(existingOrder?.paymentSenderName || currentUser.name || '');
    setPaymentReceiptUrl('');
    setPaymentNotes('');
    setUploadNotice(null);
    setShowInlineQris(false);
  };

  // Step 1 -> Step 2
  const startCheckoutForPlan = (plan: GlobalServiceItem, preferredCycle?: BillingCycle) => {
    const pricing = getPlanPricingBreakdown(plan);
    const chosenCycle: BillingCycle =
      preferredCycle === 'yearly' && pricing.yearlyPrice > 0
        ? 'yearly'
        : preferredCycle === 'monthly' && pricing.monthlyPrice > 0
        ? 'monthly'
        : cardCycleChoice[plan.id] === 'yearly' && pricing.yearlyPrice > 0
        ? 'yearly'
        : cardCycleChoice[plan.id] === 'monthly' && pricing.monthlyPrice > 0
        ? 'monthly'
        : cycleFilter === 'yearly' && pricing.yearlyPrice > 0
        ? 'yearly'
        : cycleFilter === 'monthly' && pricing.monthlyPrice > 0
        ? 'monthly'
        : plan.billingCycle;

    const minDur = chosenCycle === 'yearly' ? pricing.yearlyMin : pricing.monthlyMin;
    setSelectedPlan(plan);
    setSelectedBillingCycle(chosenCycle);
    setActiveOrderForWizard(null);
    setDurationCount(minDur);
    setSelectedPaymentPlan('dp');
    resetPaymentForm();
    setBanner(null);
    setWizardStep('checkout');
    if (section !== 'packages' && onNavigateSection) {
      preserveWizardOnSectionChangeRef.current = true;
      onNavigateSection('packages');
    }
  };

  const switchWizardCycle = (nextCycle: BillingCycle) => {
    if (!selectedPlan) return;
    const pricing = getPlanPricingBreakdown(selectedPlan);
    if (nextCycle === 'yearly' && pricing.yearlyPrice <= 0) return;
    if (nextCycle === 'monthly' && pricing.monthlyPrice <= 0) return;
    setSelectedBillingCycle(nextCycle);
    setDurationCount(nextCycle === 'yearly' ? pricing.yearlyMin : pricing.monthlyMin);
  };

  // Existing order (pending_payment, rejected, or trial_active pelunasan) -> Step 3
  const openPaymentStepForOrder = (order: TenantSubscriptionOrder) => {
    setSelectedPlan(null);
    setActiveOrderForWizard(order);
    resetPaymentForm(order);
    setBanner(null);
    setWizardStep('payment');
    if (section !== 'packages' && onNavigateSection) {
      preserveWizardOnSectionChangeRef.current = true;
      onNavigateSection('packages');
    }
  };

  const exitWizard = () => {
    setWizardStep('catalog');
    setSelectedPlan(null);
    setActiveOrderForWizard(null);
    setUploadNotice(null);
    setShowInlineQris(false);
  };

  const handleCopyAccount = async () => {
    if (!platformBilling.accountNumber) return;
    try {
      await navigator.clipboard.writeText(platformBilling.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingReceipt(true);
    setUploadNotice(null);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'receipts',
        maxWidth: 1200,
        quality: 0.84,
        authToken,
      });
      setPaymentReceiptUrl(uploaded.url);
    } catch (err: unknown) {
      setUploadNotice(
        err instanceof Error
          ? `${err.message} Anda tetap dapat melanjutkan konfirmasi dengan mengisi Nama Pengirim.`
          : 'Unggah gambar sedang tidak tersedia. Anda tetap dapat mengisi Nama Pengirim.'
      );
    } finally {
      setIsUploadingReceipt(false);
      e.target.value = '';
    }
  };

  // Derived pricing for new checkout (Step 2 & Step 3)
  const newCheckoutCalc = useMemo(() => {
    if (!selectedPlan) return null;
    const pricing = getPlanPricingBreakdown(selectedPlan);
    const effectiveCycle: BillingCycle =
      selectedBillingCycle === 'yearly' && pricing.yearlyPrice > 0
        ? 'yearly'
        : selectedBillingCycle === 'monthly' && pricing.monthlyPrice > 0
        ? 'monthly'
        : selectedPlan.billingCycle;
    const unitPrice =
      effectiveCycle === 'yearly'
        ? pricing.yearlyPrice || selectedPlan.defaultPrice
        : pricing.monthlyPrice || selectedPlan.defaultPrice;
    const minDur = effectiveCycle === 'yearly' ? pricing.yearlyMin : pricing.monthlyMin;
    const validDur = Math.max(minDur, Math.floor(durationCount || minDur));
    const totalAmount = unitPrice * validDur;
    const dpAmount = Math.round((totalAmount * dpPercentage) / 100);
    const dueNow = selectedPaymentPlan === 'dp' ? dpAmount : totalAmount;
    const remainingAfterNow = Math.max(0, totalAmount - dueNow);
    return {
      billingCycle: effectiveCycle,
      unitPrice,
      pricing,
      minDur,
      durationCount: validDur,
      totalAmount,
      dpAmount,
      dueNow,
      remainingAfterNow,
    };
  }, [selectedPlan, selectedBillingCycle, durationCount, selectedPaymentPlan, dpPercentage]);

  // Step 3 submission (New checkout OR existing order confirmation/pelunasan)
  const handleConfirmPaymentSubmit = async (payNow: boolean) => {
    if (payNow && !paymentSenderName.trim() && !paymentReceiptUrl.trim()) {
      setUploadNotice(
        'Isi Nama Pengirim Rekening atau unggah Bukti Transfer agar pembayaran dapat diverifikasi Super Admin.'
      );
      return;
    }

    const ok = await confirm({
      title: payNow ? 'Simpan & Kirim Konfirmasi Pembayaran?' : 'Simpan Tagihan Langganan?',
      description: payNow
        ? 'Bukti dan detail pembayaran Anda akan dikirim untuk diverifikasi Super Admin.'
        : 'Tagihan langganan akan dibuat dan tersimpan di daftar tagihan (bayar nanti).',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;

    setIsSubmitting(true);
    setUploadNotice(null);
    setBanner(null);

    try {
      if (activeOrderForWizard) {
        // Confirming payment or Pelunasan on existing order
        const res = await fetch(
          `/api/tenant/subscription-orders/${encodeURIComponent(
            activeOrderForWizard.id
          )}/confirm-payment`,
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
            body: JSON.stringify({
              paymentMethod,
              paymentBankName: paymentBankName.trim(),
              paymentSenderName: paymentSenderName.trim(),
              paymentReceiptUrl: paymentReceiptUrl.trim(),
              paymentNotes: paymentNotes.trim(),
            }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = String(data?.error || 'Gagal mengirim konfirmasi pembayaran.');
          setUploadNotice(msg);
          toast.error(msg);
          return;
        }
        const updatedOrder = data?.order as TenantSubscriptionOrder | undefined;
        if (updatedOrder) {
          setTenantOrders((prev) =>
            prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
          );
          setActiveOrderForWizard(updatedOrder);
        }
        toast.success('Konfirmasi pembayaran berhasil dikirim.');
        setWizardStep('confirmation');
        await loadSubscriptionData();
        return;
      }

      if (!selectedPlan || !newCheckoutCalc) return;

      const res = await fetch('/api/tenant/subscription-checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          serviceId: selectedPlan.id,
          tenantId: currentTenant?.id || activeTenantId || 'default',
          billingCycle: newCheckoutCalc.billingCycle,
          durationCount: newCheckoutCalc.durationCount,
          paymentPlan: selectedPaymentPlan,
          paymentMethod,
          paymentBankName: payNow ? paymentBankName.trim() : undefined,
          paymentSenderName: payNow ? paymentSenderName.trim() : undefined,
          paymentReceiptUrl: payNow ? paymentReceiptUrl.trim() : undefined,
          paymentNotes: paymentNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error || 'Gagal memproses checkout langganan.');
        setUploadNotice(msg);
        toast.error(msg);
        return;
      }
      const createdOrder = data?.order as TenantSubscriptionOrder | undefined;
      if (createdOrder) {
        setTenantOrders((prev) => [createdOrder, ...prev]);
        setActiveOrderForWizard(createdOrder);
      }
      toast.success(
        payNow ? 'Konfirmasi pembayaran berhasil dikirim.' : 'Order langganan berhasil dibuat.'
      );
      setWizardStep('confirmation');
      await loadSubscriptionData();
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat memproses transaksi langganan.';
      setUploadNotice(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Flattened payment history entries across all orders
  const flattenedPaymentHistory = useMemo(() => {
    const rows: Array<{
      entry: SubscriptionPaymentRecord;
      order: TenantSubscriptionOrder;
    }> = [];
    for (const order of tenantOrders) {
      if (Array.isArray(order.paymentHistory) && order.paymentHistory.length > 0) {
        for (const entry of order.paymentHistory) {
          rows.push({ entry, order });
        }
      } else if (order.paidSubmittedAt || order.paymentSenderName || order.paymentReceiptUrl) {
        const legacyStage: 'dp' | 'pelunasan' | 'full' =
          order.paymentPlan === 'dp' && (order.paidAmount || 0) < order.amount ? 'dp' : 'full';
        const legacyAmount =
          (order.paidAmount || 0) > 0
            ? (order.paidAmount as number)
            : order.paymentPlan === 'dp'
            ? (order.dpAmount ?? order.amount)
            : order.amount;
        rows.push({
          entry: {
            id: `legacy_${order.id}`,
            stage: legacyStage,
            amount: legacyAmount,
            paymentMethod: order.paymentMethod,
            paymentBankName: order.paymentBankName,
            paymentSenderName: order.paymentSenderName,
            paymentReceiptUrl: order.paymentReceiptUrl,
            paymentNotes: order.paymentNotes,
            submittedAt: order.paidSubmittedAt || order.createdAt,
            status:
              order.status === 'confirmed'
                ? 'confirmed'
                : order.status === 'rejected'
                ? 'rejected'
                : 'waiting_confirmation',
            confirmedAt: order.confirmedAt,
            confirmedBy: order.confirmedBy,
            rejectionReason: order.rejectionReason,
          },
          order,
        });
      }
    }
    return rows.sort((a, b) =>
      String(b.entry.submittedAt || '').localeCompare(String(a.entry.submittedAt || ''))
    );
  }, [tenantOrders]);

  const unpaidOrders = useMemo(
    () =>
      tenantOrders.filter(
        (o) =>
          o.status === 'pending_payment' ||
          o.status === 'waiting_confirmation' ||
          o.status === 'trial_active' ||
          o.status === 'rejected'
      ),
    [tenantOrders]
  );

  const trialOrderNeedingSettlement = useMemo(
    () =>
      tenantOrders.find(
        (o) => o.status === 'trial_active' && (o.remainingAmount || 0) > 0
      ) || null,
    [tenantOrders]
  );

  const activeServiceDetails = useMemo(() => {
    const activeCode = (subMeta?.plan || currentTenant?.plan || '').toLowerCase();
    const activeId = subMeta?.serviceId || '';
    return (
      services.find((s) => s.id === activeId) ||
      services.find((s) => (s.code || '').toLowerCase() === activeCode) ||
      null
    );
  }, [services, subMeta, currentTenant]);

  const contractOrder = useMemo(() => {
    if (selectedContractOrderId) {
      const found = tenantOrders.find((o) => o.id === selectedContractOrderId);
      if (found) return found;
    }
    return (
      tenantOrders.find((o) => o.status === 'confirmed') ||
      tenantOrders.find((o) => o.status === 'trial_active') ||
      tenantOrders[0] ||
      null
    );
  }, [tenantOrders, selectedContractOrderId]);

  const activePlanCode = (subMeta?.plan || currentTenant?.plan || 'pro').toLowerCase();
  const activeServiceId = subMeta?.serviceId || '';
  const isTrialStatus = subMeta?.subscriptionStatus === 'trial';
  const isTrialExpired = subMeta?.subscriptionStatus === 'trial_expired';
  const expiresLabel = formatDateId(subMeta?.expiresAt || currentTenant?.subscriptionExpiresAt);
  const subscribedLabel = formatDateId(subMeta?.subscribedAt);
  const trialEndsLabel = formatDateId(subMeta?.trialEndsAt);

  const filteredServices = services.filter((item) => {
    const pricing = getPlanPricingBreakdown(item);
    if (cycleFilter === 'all') return true;
    if (cycleFilter === 'monthly') return pricing.monthlyPrice > 0;
    return pricing.yearlyPrice > 0;
  });

  // Smooth, fluid 4-Step Progress Stepper
  const renderStepHeader = (currentStep: WizardStep) => {
    const steps: Array<{ id: WizardStep; num: number; label: string; hint: string }> = [
      { id: 'catalog', num: 1, label: 'Pilih Layanan', hint: 'Paket & tarif' },
      { id: 'checkout', num: 2, label: 'Checkout', hint: 'Durasi & DP' },
      { id: 'payment', num: 3, label: 'Pembayaran', hint: 'Transfer & bukti' },
      { id: 'confirmation', num: 4, label: 'Konfirmasi', hint: 'Status aktivasi' },
    ];
    const currentIndex = steps.findIndex((s) => s.id === currentStep);
    const activeMeta = steps[currentIndex] || steps[0];

    const handleJumpStep = (targetId: WizardStep, targetIdx: number) => {
      if (targetIdx >= currentIndex) return;
      if (targetId === 'catalog') {
        exitWizard();
        return;
      }
      if (targetId === 'checkout' && !activeOrderForWizard && selectedPlan) {
        setWizardStep('checkout');
      }
    };

    return (
      <div className="bg-white px-5 py-4 sm:px-6 sm:py-5 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E6F4FF] text-[#1677FF]">
              Langkah {activeMeta.num} dari 4
            </span>
            <span className="text-xs font-semibold text-slate-700">
              {activeMeta.label}
            </span>
          </div>

          <span className="text-[11px] text-slate-400">
            {currentStep === 'catalog'
              ? 'Alur berlangganan platform'
              : 'Klik langkah hijau di bawah untuk kembali'}
          </span>
        </div>

        {/* Desktop Smooth Connected Stepper */}
        <div className="hidden sm:flex items-start justify-between">
          {steps.map((step, idx) => {
            const isCompleted = idx < currentIndex;
            const isCurrent = idx === currentIndex;
            const canClickBack =
              isCompleted &&
              (step.id === 'catalog' || (step.id === 'checkout' && !activeOrderForWizard && Boolean(selectedPlan)));

            return (
              <React.Fragment key={step.id}>
                <button
                  type="button"
                  disabled={!canClickBack}
                  onClick={() => handleJumpStep(step.id, idx)}
                  className={`group flex items-center gap-3 text-left transition-opacity ${
                    canClickBack ? 'cursor-pointer hover:opacity-85' : 'cursor-default'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-all ${
                      isCurrent
                        ? 'bg-[#1677FF] text-white ring-4 ring-[#1677FF]/15 shadow-xs'
                        : isCompleted
                        ? 'bg-[#389E0D] text-white'
                        : 'bg-slate-100 text-slate-400 border border-slate-200'
                    }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4" /> : step.num}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`text-xs leading-tight ${
                        isCurrent
                          ? 'font-bold text-slate-900'
                          : isCompleted
                          ? 'font-semibold text-[#237804]'
                          : 'font-medium text-slate-400'
                      }`}
                    >
                      {step.label}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        isCurrent
                          ? 'text-[#1677FF]'
                          : isCompleted
                          ? 'text-slate-500'
                          : 'text-slate-400'
                      }`}
                    >
                      {step.hint}
                    </div>
                  </div>
                </button>

                {idx < steps.length - 1 && (
                  <div className="flex-1 px-3 pt-4">
                    <div
                      className={`h-0.5 w-full rounded-full transition-colors ${
                        idx < currentIndex ? 'bg-[#389E0D]' : 'bg-slate-200'
                      }`}
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Mobile Compact Progress Track */}
        <div className="sm:hidden space-y-2.5">
          <div className="flex items-center gap-1.5">
            {steps.map((step, idx) => (
              <div
                key={step.id}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  idx < currentIndex
                    ? 'bg-[#389E0D]'
                    : idx === currentIndex
                    ? 'bg-[#1677FF]'
                    : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center justify-between text-[11px]">
            {steps.map((step, idx) => (
              <span
                key={step.id}
                className={
                  idx === currentIndex
                    ? 'font-bold text-[#1677FF]'
                    : idx < currentIndex
                    ? 'font-medium text-[#389E0D]'
                    : 'text-slate-400'
                }
              >
                {step.num}. {step.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // RENDER STEP 2: FULL-PAGE CHECKOUT
  if (wizardStep === 'checkout' && selectedPlan && newCheckoutCalc) {
    const activeCycle = newCheckoutCalc.billingCycle;
    const unitLabel = getCycleUnitLabel(activeCycle);
    const minDur = newCheckoutCalc.minDur;
    const pricing = newCheckoutCalc.pricing;
    const presetDurations =
      activeCycle === 'yearly'
        ? Array.from(new Set([minDur, minDur + 1, minDur + 2])).sort((a, b) => a - b)
        : Array.from(new Set([minDur, Math.max(minDur, 12), Math.max(minDur, 24)])).sort(
            (a, b) => a - b
          );

    return (
      <div className="max-w-6xl space-y-5">
        {renderStepHeader('checkout')}

        <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs overflow-hidden">
          <div className="px-5 py-4 sm:px-6 border-b border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Langkah 2 — Checkout &amp; Pilih Skema Pembayaran
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tentukan durasi berlangganan minimal sesuai aturan paket dan pilih pembayaran DP atau Lunas.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
              {selectedPlan.name} ({activeCycle === 'yearly' ? 'Tahunan' : 'Bulanan'})
            </span>
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs items-start">
            {/* Left Column: Selected Package, Duration & Payment Plan */}
            <div className="lg:col-span-7 space-y-6">
              {/* Selected Package Summary */}
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                    Layanan Dipilih ({activeCycle === 'yearly' ? 'Per Tahun Sekaligus' : 'Bulanan'})
                  </div>
                  <div className="text-sm font-bold text-slate-900">{selectedPlan.name}</div>
                  <div className="text-[11px] text-slate-600">
                    Bisnis / Tenant: <strong>{currentTenant?.name || 'Tenant Aktif'}</strong> &bull; Minimal
                    pembelian: <strong>{minDur} {unitLabel}</strong>
                  </div>
                </div>
                <div className="sm:text-right shrink-0">
                  <div className="text-[11px] text-slate-500">Harga Satuan</div>
                  <div className="text-base font-bold font-mono text-[#1677FF]">
                    Rp {newCheckoutCalc.unitPrice.toLocaleString('id-ID')}
                    <span className="text-xs font-normal text-slate-500"> / {unitLabel}</span>
                  </div>
                </div>
              </div>

              {/* Monthly vs Yearly Savings Switcher Banner */}
              {pricing.hasDualPricing && pricing.savingsAmount > 0 && (
                activeCycle === 'monthly' ? (
                  <div className="p-4 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-[#237804] flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-[#389E0D] shrink-0" />
                        <span>
                          Lebih Hemat Rp {pricing.savingsAmount.toLocaleString('id-ID')} ({pricing.savingsPercent}%) jika Per Tahun Sekaligus!
                        </span>
                      </div>
                      <p className="text-[11px] text-[#389E0D] leading-relaxed">
                        Jika bayar bulanan 12 bln total{' '}
                        <strong className="font-mono">
                          Rp {pricing.annualizedMonthly.toLocaleString('id-ID')}
                        </strong>
                        , sedangkan per tahun sekaligus cukup{' '}
                        <strong className="font-mono">
                          Rp {pricing.yearlyPrice.toLocaleString('id-ID')}
                        </strong>{' '}
                        (setara Rp {pricing.equivalentPerMonth.toLocaleString('id-ID')}/bln).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchWizardCycle('yearly')}
                      className="h-9 px-3.5 rounded-lg bg-[#389E0D] hover:bg-[#237804] text-white font-semibold shrink-0 shadow-xs"
                    >
                      Pilih Tahunan (Hemat Rp {pricing.savingsAmount.toLocaleString('id-ID')})
                    </button>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="text-[11px] text-[#237804]">
                      <strong>Pilihan Hemat Aktif:</strong> Anda berhemat{' '}
                      <strong className="font-mono">
                        Rp {pricing.savingsAmount.toLocaleString('id-ID')} ({pricing.savingsPercent}%)
                      </strong>{' '}
                      dibanding pembayaran bulanan selama 12 bulan (Rp{' '}
                      {pricing.annualizedMonthly.toLocaleString('id-ID')}).
                    </div>
                    <button
                      type="button"
                      onClick={() => switchWizardCycle('monthly')}
                      className="text-[11px] font-semibold text-[#1677FF] hover:underline shrink-0 text-left"
                    >
                      Beralih ke Bulanan (Rp {pricing.monthlyPrice.toLocaleString('id-ID')}/bln)
                    </button>
                  </div>
                )
              )}

              {/* Duration Selection */}
              <div className="space-y-2.5">
                <label className="block font-semibold text-slate-800">
                  1. Pilih Durasi Langganan (Minimal {minDur} {unitLabel})
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  {presetDurations.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDurationCount(preset)}
                      className={`px-3.5 py-2 rounded-lg border font-semibold transition-colors ${
                        durationCount === preset
                          ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                          : 'bg-white text-slate-700 border-[#E6EBF1] hover:border-[#91CAFF]'
                      }`}
                    >
                      {preset} {unitLabel}
                      {preset === minDur ? ' (Minimal)' : ''}
                    </button>
                  ))}

                  <div className="inline-flex items-center border border-[#E6EBF1] rounded-lg overflow-hidden bg-white sm:ml-auto">
                    <button
                      type="button"
                      onClick={() => setDurationCount((prev) => Math.max(minDur, prev - 1))}
                      disabled={durationCount <= minDur}
                      className="px-3 py-2 text-slate-700 hover:bg-slate-100 disabled:opacity-40 font-bold"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={minDur}
                      max={60}
                      value={durationCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDurationCount(Number.isFinite(val) ? val : minDur);
                      }}
                      onBlur={() =>
                        setDurationCount((prev) => Math.max(minDur, Math.min(60, Math.floor(prev || minDur))))
                      }
                      className="w-16 text-center py-2 font-mono font-bold text-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setDurationCount((prev) => Math.min(60, prev + 1))}
                      className="px-3 py-2 text-slate-700 hover:bg-slate-100 font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Payment Scheme Choice: DP vs Lunas */}
              <div className="space-y-2.5">
                <label className="block font-semibold text-slate-800">
                  2. Pilih Skema Pembayaran
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentPlan('dp')}
                    className={`p-4 rounded-xl border text-left transition-all space-y-1.5 ${
                      selectedPaymentPlan === 'dp'
                        ? 'bg-[#E6F4FF]/70 border-[#1677FF] ring-2 ring-[#1677FF]/15'
                        : 'bg-white border-[#E6EBF1] hover:border-[#91CAFF]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 text-sm">
                        Bayar DP {dpPercentage}% (+ Trial {trialDays} Hari)
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          selectedPaymentPlan === 'dp'
                            ? 'border-[#1677FF] bg-[#1677FF] text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {selectedPaymentPlan === 'dp' && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-[#1677FF] text-base">
                      Rp {newCheckoutCalc.dpAmount.toLocaleString('id-ID')}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Setelah DP dikonfirmasi Super Admin, tenant masuk sesi <strong>Trial {trialDays} Hari</strong>. Masa aktif penuh {newCheckoutCalc.durationCount} {unitLabel} berjalan setelah pelunasan dikonfirmasi.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedPaymentPlan('full')}
                    className={`p-4 rounded-xl border text-left transition-all space-y-1.5 ${
                      selectedPaymentPlan === 'full'
                        ? 'bg-[#F6FFED]/70 border-[#389E0D] ring-2 ring-[#389E0D]/15'
                        : 'bg-white border-[#E6EBF1] hover:border-[#B7EB8F]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 text-sm">
                        Bayar Lunas 100% Sekaligus
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          selectedPaymentPlan === 'full'
                            ? 'border-[#389E0D] bg-[#389E0D] text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {selectedPaymentPlan === 'full' && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-[#389E0D] text-base">
                      Rp {newCheckoutCalc.totalAmount.toLocaleString('id-ID')}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Langsung mengaktifkan paket penuh <strong>{newCheckoutCalc.durationCount} {unitLabel}</strong> terhitung sejak tanggal pembayaran dikonfirmasi Super Admin tanpa sisa tagihan.
                    </p>
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Cost Summary & Actions */}
            <div className="lg:col-span-5 p-5 rounded-2xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-4">
              <div className="text-sm font-bold text-slate-900 pb-2 border-b border-[#E6EBF1]">
                Ringkasan Checkout
              </div>

              <div className="space-y-2.5">
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>
                    Harga Paket ({newCheckoutCalc.durationCount} {unitLabel} x Rp{' '}
                    {newCheckoutCalc.unitPrice.toLocaleString('id-ID')})
                  </span>
                  <span className="font-mono font-semibold text-slate-900 shrink-0">
                    Rp {newCheckoutCalc.totalAmount.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>Skema Dipilih</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedPaymentPlan === 'dp'
                      ? `DP ${dpPercentage}% (Trial ${trialDays} Hari)`
                      : 'Bayar Lunas 100%'}
                  </span>
                </div>
                <div className="pt-3 border-t border-[#E6EBF1] flex justify-between items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">
                    Tagihan Sekarang
                  </span>
                  <span className="font-mono font-bold text-xl text-[#1677FF]">
                    Rp {newCheckoutCalc.dueNow.toLocaleString('id-ID')}
                  </span>
                </div>
                {selectedPaymentPlan === 'dp' && (
                  <div className="p-2.5 rounded-lg bg-[#F9F0FF] border border-[#D3ADF7] flex justify-between gap-2 text-[11px] text-[#531DAB] font-medium">
                    <span>Sisa Pelunasan Setelah Trial</span>
                    <span className="font-mono font-semibold shrink-0">
                      Rp {newCheckoutCalc.remainingAfterNow.toLocaleString('id-ID')}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={() => setWizardStep('payment')}
                  className="w-full h-10 px-5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <span>Lanjut ke Pembayaran</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={exitWizard}
                  className="w-full h-9 px-4 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg text-slate-700 hover:text-[#1677FF] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Ganti Paket Layanan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // RENDER STEP 3: FULL-PAGE PEMBAYARAN
  if (
    wizardStep === 'payment' &&
    ((selectedPlan && newCheckoutCalc) || activeOrderForWizard)
  ) {
    const isExistingSettlement =
      Boolean(activeOrderForWizard) &&
      (activeOrderForWizard!.status === 'trial_active' ||
        (activeOrderForWizard!.paidAmount || 0) > 0);
    const serviceTitle = activeOrderForWizard
      ? activeOrderForWizard.serviceName
      : selectedPlan!.name;
    const cycleUnit = getCycleUnitLabel(
      activeOrderForWizard ? activeOrderForWizard.billingCycle : newCheckoutCalc!.billingCycle
    );
    const durCount = activeOrderForWizard
      ? activeOrderForWizard.durationCount || 1
      : newCheckoutCalc!.durationCount;
    const totalContract = activeOrderForWizard
      ? activeOrderForWizard.amount
      : newCheckoutCalc!.totalAmount;
    const alreadyPaid = activeOrderForWizard ? activeOrderForWizard.paidAmount || 0 : 0;
    const amountDueNow = activeOrderForWizard
      ? getOrderDueAmount(activeOrderForWizard, dpPercentage)
      : newCheckoutCalc!.dueNow;

    return (
      <div className="max-w-6xl space-y-5">
        {renderStepHeader('payment')}

        <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs overflow-hidden">
          <div className="px-5 py-4 sm:px-6 border-b border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Langkah 3 — Pembayaran &amp; Upload Bukti Transfer
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isExistingSettlement
                  ? `Pelunasan Sisa Tagihan untuk ${activeOrderForWizard?.invoiceCode}`
                  : activeOrderForWizard
                  ? `Konfirmasi Pembayaran untuk ${activeOrderForWizard.invoiceCode}`
                  : 'Transfer sesuai nominal tagihan di samping lalu unggah bukti transfer atau isi nama pengirim.'}
              </p>
            </div>
            {activeOrderForWizard && (
              <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
                {activeOrderForWizard.invoiceCode}
              </span>
            )}
          </div>

          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs items-start">
            {/* Left Column: Amount Due + Destination Bank/QRIS */}
            <div className="lg:col-span-5 space-y-4">
              {/* Payment Summary */}
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
                <div>
                  <div className="text-[11px] text-slate-500">Harus Dibayar Sekarang</div>
                  <div className="text-2xl font-bold font-mono text-[#1677FF] mt-0.5">
                    Rp {amountDueNow.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-[#E6EBF1] space-y-1">
                  <div className="font-bold text-slate-900">
                    {serviceTitle} ({durCount} {cycleUnit})
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Total Kontrak: <strong className="font-mono">Rp {totalContract.toLocaleString('id-ID')}</strong>
                    {alreadyPaid > 0 && (
                      <>
                        {' '}
                        &bull; Terbayar:{' '}
                        <strong className="font-mono text-[#389E0D]">
                          Rp {alreadyPaid.toLocaleString('id-ID')}
                        </strong>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-[#0958D9] font-medium">
                    Tahap:{' '}
                    {isExistingSettlement
                      ? 'Pelunasan Sisa Tagihan (Aktivasi Paket Penuh)'
                      : selectedPaymentPlan === 'dp' && !activeOrderForWizard
                      ? `Down Payment ${dpPercentage}% (Trial ${trialDays} Hari)`
                      : activeOrderForWizard?.paymentPlan === 'dp'
                      ? `Down Payment ${dpPercentage}% (Trial ${trialDays} Hari)`
                      : 'Pembayaran Lunas 100%'}
                  </div>
                </div>
              </div>

              {/* Platform Destination Account + Inline QRIS */}
              <div className="p-4 rounded-xl bg-[#E6F4FF]/70 border border-[#91CAFF] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#0958D9]">
                    <Landmark className="w-4 h-4" />
                    <span>Rekening Tujuan Platform</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    className="px-2.5 py-1 rounded bg-white border border-[#91CAFF] text-[#1677FF] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[#BAE0FF]/40"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedAccount ? 'Tersalin' : 'Salin No. Rek'}</span>
                  </button>
                </div>

                <div className="space-y-1 text-slate-700">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Bank:</span>
                    <strong>{platformBilling.bankName}</strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">No. Rekening:</span>
                    <strong className="font-mono">{platformBilling.accountNumber}</strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Atas Nama:</span>
                    <strong>{platformBilling.accountHolder}</strong>
                  </div>
                </div>

                {platformBilling.qrisNote && (
                  <p className="text-[11px] text-slate-600">{platformBilling.qrisNote}</p>
                )}

                {platformBilling.qrisImageUrl && (
                  <div className="pt-3 border-t border-[#91CAFF]/50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={platformBilling.qrisImageUrl}
                          alt="QRIS Platform"
                          className="w-14 h-14 rounded-lg border border-[#91CAFF] bg-white p-1 object-contain"
                        />
                        <div>
                          <div className="font-semibold text-[#0958D9] inline-flex items-center gap-1">
                            <QrCode className="w-3.5 h-3.5" />
                            <span>QRIS Resmi Platform</span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            Scan via e-wallet / m-banking
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowInlineQris((prev) => !prev)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#91CAFF] text-[#1677FF] font-semibold inline-flex items-center gap-1 hover:bg-[#BAE0FF]/40 text-[11px]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{showInlineQris ? 'Tutup' : 'Perbesar'}</span>
                      </button>
                    </div>

                    {showInlineQris && (
                      <div className="p-4 rounded-xl bg-white border border-[#91CAFF] flex flex-col items-center gap-2">
                        <img
                          src={platformBilling.qrisImageUrl}
                          alt="QRIS Pembayaran Platform"
                          className="max-w-xs w-full h-auto object-contain rounded-lg"
                        />
                        <div className="text-[11px] text-slate-500 font-medium">
                          {platformBilling.accountHolder} &bull; Rp {amountDueNow.toLocaleString('id-ID')}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Payment Input Form & Actions */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Metode Pembayaran
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(
                        e.target.value as TenantSubscriptionOrder['paymentMethod']
                      )
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 bg-white focus:outline-none focus:border-[#1677FF]"
                  >
                    <option value="transfer_bank">Transfer Bank</option>
                    <option value="qris">QRIS</option>
                    <option value="virtual_account">Virtual Account</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Pengirim / Pemilik Rekening
                  </label>
                  <input
                    type="text"
                    value={paymentSenderName}
                    onChange={(e) => setPaymentSenderName(e.target.value)}
                    placeholder="Contoh: PT Karya Kreasi / Budi"
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bank / E-Wallet Pengirim (Opsional)
                  </label>
                  <input
                    type="text"
                    value={paymentBankName}
                    onChange={(e) => setPaymentBankName(e.target.value)}
                    placeholder="BCA / Mandiri / BRI / Gopay / OVO"
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Upload Bukti Transfer (Opsional)
                  </label>
                  <label className="h-[38px] px-3 border border-dashed border-[#91CAFF] bg-[#FAFAFA] hover:bg-[#E6F4FF]/40 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer text-[#1677FF] font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isUploadingReceipt
                        ? 'Mengunggah...'
                        : paymentReceiptUrl
                        ? 'Bukti Terunggah (Ganti Gambar)'
                        : 'Pilih Gambar Bukti Transfer'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingReceipt}
                      onChange={handleReceiptFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {paymentReceiptUrl && (
                <div className="p-3 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[#237804]">
                    <span className="font-semibold text-[11px]">
                      Pratinjau Bukti Transfer Siap Dikirim
                    </span>
                    <button
                      type="button"
                      onClick={() => setPaymentReceiptUrl('')}
                      className="text-[#CF1322] font-semibold hover:underline text-[11px]"
                    >
                      Hapus Gambar
                    </button>
                  </div>
                  <img
                    src={paymentReceiptUrl}
                    alt="Pratinjau Bukti Transfer"
                    className="max-h-56 w-auto rounded-lg border border-[#B7EB8F] bg-white"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan Pembayaran (Opsional)
                </label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Contoh: Transfer DP 30% atau Pelunasan langganan"
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              {uploadNotice && (
                <div className="p-3 rounded-lg bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] text-[11px]">
                  {uploadNotice}
                </div>
              )}

              <div className="pt-3 border-t border-[#F0F0F0] flex flex-col sm:flex-row justify-between gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    if (activeOrderForWizard) {
                      exitWizard();
                    } else {
                      setWizardStep('checkout');
                    }
                  }}
                  className="h-10 px-4 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{activeOrderForWizard ? 'Kembali ke Paket' : 'Kembali ke Checkout'}</span>
                </button>

                <div className="flex flex-col sm:flex-row gap-2">
                  {!activeOrderForWizard && (
                    <button
                      type="button"
                      disabled={isSubmitting || isUploadingReceipt}
                      onClick={() => handleConfirmPaymentSubmit(false)}
                      className="h-10 px-4 bg-[#FAFAFA] hover:bg-slate-100 border border-[#E6EBF1] text-slate-700 rounded-lg font-medium"
                    >
                      Simpan Tagihan (Bayar Nanti)
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSubmitting || isUploadingReceipt}
                    onClick={() => handleConfirmPaymentSubmit(true)}
                    className="h-10 px-5 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isSubmitting
                        ? 'Mengirim Konfirmasi...'
                        : 'Kirim Konfirmasi Pembayaran'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // RENDER STEP 4: FULL-PAGE KONFIRMASI
  if (wizardStep === 'confirmation' && activeOrderForWizard) {
    const badge = ORDER_STATUS_BADGES[activeOrderForWizard.status];
    const isPending = activeOrderForWizard.status === 'pending_payment';
    const isWaiting = activeOrderForWizard.status === 'waiting_confirmation';

    return (
      <div className="max-w-6xl space-y-5">
        {renderStepHeader('confirmation')}

        <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs p-5 sm:p-6 space-y-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#F0F0F0]">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                  isPending
                    ? 'bg-[#FFFBE6] text-[#AD6800]'
                    : isWaiting
                    ? 'bg-[#E6F4FF] text-[#1677FF]'
                    : 'bg-[#F6FFED] text-[#389E0D]'
                }`}
              >
                {isPending || isWaiting ? (
                  <Clock className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isPending
                    ? 'Tagihan Langganan Berhasil Dibuat'
                    : 'Konfirmasi Pembayaran Terkirim'}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isPending
                    ? 'Silakan selesaikan transfer sesuai tagihan lalu unggah bukti bayar di menu Tagihan.'
                    : 'Pembayaran Anda tercatat dan sedang menunggu verifikasi Super Admin.'}
                </p>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border self-start ${badge.className}`}
            >
              <span>{badge.label}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Kode Invoice</div>
              <div className="font-mono font-bold text-[#1677FF] text-sm mt-0.5">
                {activeOrderForWizard.invoiceCode}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Paket &amp; Durasi</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {activeOrderForWizard.serviceName} ({activeOrderForWizard.durationCount || 1}{' '}
                {getCycleUnitLabel(activeOrderForWizard.billingCycle)})
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Total Kontrak</div>
              <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                Rp {activeOrderForWizard.amount.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">
                {isPending ? 'Nominal Tagihan' : 'Nominal Diajukan'}
              </div>
              <div className="font-mono font-bold text-[#1677FF] text-sm mt-0.5">
                Rp {getOrderDueAmount(activeOrderForWizard, dpPercentage).toLocaleString('id-ID')}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#E6F4FF]/60 border border-[#91CAFF] text-[#0958D9] space-y-1">
            <div className="font-semibold">Informasi Aktivasi &amp; Masa Trial</div>
            <p className="text-[11px] leading-relaxed">
              {activeOrderForWizard.paymentPlan === 'dp' && activeOrderForWizard.paidAmount === 0
                ? `Setelah DP ${activeOrderForWizard.dpPercentage || dpPercentage}% dikonfirmasi Super Admin, akun bisnis Anda langsung memperoleh akses Trial ${activeOrderForWizard.trialDays || trialDays} Hari sebelum pelunasan. Setelah pelunasan dikonfirmasi, masa aktif penuh berjalan sejak tanggal aktivasi.`
                : 'Setelah Super Admin memverifikasi bukti transfer, masa aktif paket penuh langsung diaktifkan otomatis terhitung dari tanggal layanan dikonfirmasi aktif.'}
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-2">
            {isPending && (
              <button
                type="button"
                onClick={() => openPaymentStepForOrder(activeOrderForWizard)}
                className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-semibold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Bayar &amp; Upload Bukti Sekarang</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                exitWizard();
                onNavigateSection?.('bills');
              }}
              className="h-9 px-4 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] text-slate-700 rounded-lg font-medium inline-flex items-center gap-1.5"
            >
              <Receipt className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>Lihat Tagihan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exitWizard();
                onNavigateSection?.('history');
              }}
              className="h-9 px-4 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] text-slate-700 rounded-lg font-medium inline-flex items-center gap-1.5"
            >
              <History className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>Lihat Riwayat Pembayaran</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exitWizard();
                onNavigateSection?.('contract');
              }}
              className="h-9 px-4 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] text-slate-700 rounded-lg font-medium inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>Lihat Kontrak</span>
            </button>
            <button
              type="button"
              onClick={exitWizard}
              className="h-9 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium inline-flex items-center gap-1.5 ml-auto"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Daftar Paket</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SUB-MENU: TAGIHAN
  if (section === 'bills') {
    const totalUnpaidBalance = unpaidOrders.reduce(
      (sum, o) => sum + (o.remainingAmount ?? o.amount ?? 0),
      0
    );

    return (
      <div className="max-w-6xl space-y-5">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#1677FF]" />
              <h2 className="text-base font-bold text-slate-900">
                Tagihan Langganan Platform
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Daftar tagihan DP, sisa pelunasan setelah masa trial, maupun invoice yang menunggu konfirmasi Super Admin.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSubscriptionData}
              disabled={isLoading}
              className="h-9 px-3 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection?.('packages')}
              className="h-9 px-3.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Upgrade &amp; Paket</span>
            </button>
          </div>
        </div>

        {/* Summary KPI */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-white p-4 rounded-xl border border-[#E6EBF1]">
            <div className="text-[11px] text-slate-500">Total Sisa Tagihan Aktif</div>
            <div className="font-mono font-bold text-lg text-[#1677FF] mt-1">
              Rp {totalUnpaidBalance.toLocaleString('id-ID')}
            </div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-[#E6EBF1]">
            <div className="text-[11px] text-slate-500">Tagihan Perlu Pembayaran / Pelunasan</div>
            <div className="font-mono font-bold text-lg text-slate-900 mt-1">
              {
                unpaidOrders.filter(
                  (o) =>
                    o.status === 'pending_payment' ||
                    o.status === 'trial_active' ||
                    o.status === 'rejected'
                ).length
              }{' '}
              invoice
            </div>
          </div>
          <div className="bg-white p-4 rounded-xl border border-[#E6EBF1]">
            <div className="text-[11px] text-slate-500">Menunggu Verifikasi Super Admin</div>
            <div className="font-mono font-bold text-lg text-[#1677FF] mt-1">
              {unpaidOrders.filter((o) => o.status === 'waiting_confirmation').length} pembayaran
            </div>
          </div>
        </div>

        {/* Bills Table */}
        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5">Kode Invoice</th>
                  <th className="p-3.5">Paket &amp; Durasi</th>
                  <th className="p-3.5">Nilai Kontrak &amp; Termin</th>
                  <th className="p-3.5">Sisa Tagihan</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {unpaidOrders.map((order) => {
                  const badge = ORDER_STATUS_BADGES[order.status];
                  const canPayOrSettle =
                    canCheckout &&
                    (order.status === 'pending_payment' ||
                      order.status === 'rejected' ||
                      order.status === 'trial_active');
                  const isSettlement =
                    order.status === 'trial_active' || (order.paidAmount || 0) > 0;

                  return (
                    <tr key={order.id} className="hover:bg-[#FAFAFA] align-top">
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#1677FF] text-xs">
                          {order.invoiceCode}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {formatDateId(order.createdAt)}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900">{order.serviceName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {order.durationCount || 1} {getCycleUnitLabel(order.billingCycle)}
                        </div>
                      </td>
                      <td className="p-3.5 text-xs space-y-0.5">
                        <div className="font-mono font-semibold text-slate-900">
                          Total: Rp {order.amount.toLocaleString('id-ID')}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Skema:{' '}
                          {order.paymentPlan === 'dp'
                            ? `DP ${order.dpPercentage || dpPercentage}%`
                            : 'Lunas 100%'}
                          {(order.paidAmount || 0) > 0
                            ? ` • Terbayar: Rp ${(order.paidAmount || 0).toLocaleString('id-ID')}`
                            : ''}
                        </div>
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">
                          Rp {(order.remainingAmount ?? order.amount).toLocaleString('id-ID')}
                        </div>
                        {order.status === 'trial_active' && order.trialEndsAt && (
                          <div className="text-[11px] text-[#722ED1] mt-0.5">
                            Batas Trial: {formatDateId(order.trialEndsAt)}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.className}`}
                        >
                          <span>{badge.label}</span>
                        </span>
                        {order.status === 'rejected' && order.rejectionReason && (
                          <div className="text-[11px] text-[#CF1322] max-w-xs">
                            Alasan: {order.rejectionReason}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        {canPayOrSettle ? (
                          <button
                            type="button"
                            onClick={() => openPaymentStepForOrder(order)}
                            className="h-8 px-3 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {isSettlement
                                ? 'Bayar Pelunasan'
                                : order.status === 'rejected'
                                ? 'Kirim Ulang Bukti'
                                : 'Bayar Tagihan'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Sedang Diverifikasi
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {unpaidOrders.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-xs text-slate-500">
                      Tidak ada tagihan yang belum lunas saat ini. Semua transaksi Anda telah diselesaikan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // SUB-MENU: RIWAYAT PEMBAYARAN TENANT
  if (section === 'history') {
    return (
      <div className="max-w-6xl space-y-5">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#1677FF]" />
              <h2 className="text-base font-bold text-slate-900">
                Riwayat Pembayaran Tenant
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Catatan lengkap setiap termin pembayaran (DP, Pelunasan, dan Lunas 100%) beserta status verifikasi admin.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSubscriptionData}
            disabled={isLoading}
            className="h-9 px-3.5 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 self-start md:self-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5">Tanggal</th>
                  <th className="p-3.5">Invoice &amp; Paket</th>
                  <th className="p-3.5">Tahap Termin</th>
                  <th className="p-3.5">Nominal &amp; Metode</th>
                  <th className="p-3.5">Status Verifikasi</th>
                  <th className="p-3.5 text-right">Bukti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {flattenedPaymentHistory.map(({ entry, order }) => {
                  const isExpanded = expandedReceiptId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr className="hover:bg-[#FAFAFA] align-top">
                        <td className="p-3.5 whitespace-nowrap text-xs text-slate-600">
                          {formatDateId(entry.submittedAt)}
                        </td>
                        <td className="p-3.5">
                          <div className="font-mono font-bold text-[#1677FF] text-xs">
                            {order.invoiceCode}
                          </div>
                          <div className="text-xs font-medium text-slate-900 mt-0.5">
                            {order.serviceName} ({order.durationCount || 1}{' '}
                            {getCycleUnitLabel(order.billingCycle)})
                          </div>
                        </td>
                        <td className="p-3.5 whitespace-nowrap text-xs">
                          <span className="px-2 py-0.5 rounded bg-[#FAFAFA] border border-[#E6EBF1] font-semibold text-slate-700">
                            {STAGE_LABELS[entry.stage]}
                          </span>
                        </td>
                        <td className="p-3.5">
                          <div className="font-mono font-bold text-slate-900 whitespace-nowrap">
                            Rp {entry.amount.toLocaleString('id-ID')}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {METHOD_LABELS[entry.paymentMethod]}
                            {entry.paymentSenderName ? ` — a/n ${entry.paymentSenderName}` : ''}
                            {entry.paymentBankName ? ` (${entry.paymentBankName})` : ''}
                          </div>
                        </td>
                        <td className="p-3.5 space-y-1">
                          {entry.status === 'confirmed' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Terkonfirmasi</span>
                            </span>
                          ) : entry.status === 'rejected' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]">
                              <XCircle className="w-3 h-3" />
                              <span>Ditolak</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
                              <Clock className="w-3 h-3" />
                              <span>Menunggu Verifikasi</span>
                            </span>
                          )}
                          {entry.rejectionReason && (
                            <div className="text-[11px] text-[#CF1322]">
                              Catatan: {entry.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap">
                          {entry.paymentReceiptUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedReceiptId((prev) =>
                                  prev === entry.id ? null : entry.id
                                )
                              }
                              className="h-8 px-2.5 text-xs text-[#1677FF] bg-white border border-[#91CAFF] hover:bg-[#E6F4FF]/40 rounded-lg inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{isExpanded ? 'Tutup' : 'Lihat Bukti'}</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">-</span>
                          )}
                        </td>
                      </tr>

                      {isExpanded && entry.paymentReceiptUrl && (
                        <tr className="bg-[#FAFAFA]">
                          <td colSpan={6} className="p-4">
                            <div className="flex flex-col sm:flex-row gap-4 items-start">
                              <img
                                src={entry.paymentReceiptUrl}
                                alt={`Bukti pembayaran ${order.invoiceCode}`}
                                className="max-h-72 w-auto rounded-lg border border-[#E6EBF1] bg-white"
                              />
                              <div className="text-xs space-y-1 text-slate-600">
                                <div className="font-semibold text-slate-900">
                                  Detail Bukti Transfer ({STAGE_LABELS[entry.stage]})
                                </div>
                                <div>
                                  Pengirim: <strong>{entry.paymentSenderName || '-'}</strong>
                                </div>
                                <div>
                                  Bank Pengirim: <strong>{entry.paymentBankName || '-'}</strong>
                                </div>
                                {entry.paymentNotes && (
                                  <div>
                                    Catatan: <strong>{entry.paymentNotes}</strong>
                                  </div>
                                )}
                                {entry.confirmedAt && (
                                  <div className="text-[#389E0D]">
                                    Diverifikasi: {formatDateId(entry.confirmedAt)} oleh{' '}
                                    {entry.confirmedBy || 'Super Admin'}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}

                {flattenedPaymentHistory.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-xs text-slate-500">
                      Belum ada riwayat pengajuan pembayaran langganan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // SUB-MENU: KONTRAK, ARSIP & LINK TANDA TANGAN KHUSUS OWNER
  if (section === 'contract') {
    const resolvedTenantId = currentTenant?.id || activeTenantId || 'default';
    const resolvedTenantSlug = currentTenant?.slug || resolvedTenantId;
    const providerName = platformBilling.providerName || 'MEDIA CREATIVE DIGITAL';
    const providerTagline =
      platformBilling.providerTagline || 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT';

    const buildOwnerSignLink = (orderId?: string) => {
      if (typeof window === 'undefined') return '';
      const params = new URLSearchParams();
      params.set('tenant', resolvedTenantSlug);
      if (orderId) params.set('orderId', orderId);
      params.set('mode', 'sign');
      return `${window.location.origin}/dashboard/tanda-tangan-owner?${params.toString()}`;
    };

    const handleCopyOwnerLink = async (copyId: string, orderId?: string) => {
      const link = buildOwnerSignLink(orderId);
      if (!link) return;
      try {
        await navigator.clipboard.writeText(link);
        setCopiedOwnerLinkKey(copyId);
        setTimeout(() => setCopiedOwnerLinkKey((prev) => (prev === copyId ? null : prev)), 2200);
      } catch {
        // ignore clipboard error
      }
    };

    interface TenantContractEntry {
      key: string;
      order: TenantSubscriptionOrder | null;
      contractData: SubscriptionContractSignature | null;
      contractNumber: string;
      verificationStatus: 'unsigned' | 'pending_verification' | 'verified' | 'rejected';
      isSigned: boolean;
      isLocked: boolean;
      signedAt?: string;
    }

    const contractEntries: TenantContractEntry[] = tenantOrders.map((o) => {
      const c = o.contractData || null;
      const isSigned = Boolean(c?.clientSignatureDataUrl);
      const verificationStatus: TenantContractEntry['verificationStatus'] = isSigned
        ? c?.verificationStatus || 'pending_verification'
        : 'unsigned';
      return {
        key: `order:${o.id}`,
        order: o,
        contractData: c,
        contractNumber: c?.contractNumber || `MCD/PNW/${o.invoiceCode}`,
        verificationStatus,
        isSigned,
        isLocked: isSigned && verificationStatus !== 'rejected',
        signedAt: c?.clientSignedAt,
      };
    });

    const standaloneMatched =
      contractMeta &&
      ((contractMeta.orderId && tenantOrders.some((o) => o.id === contractMeta.orderId)) ||
        (contractMeta.signatureHash &&
          tenantOrders.some((o) => o.contractData?.signatureHash === contractMeta.signatureHash)) ||
        (contractMeta.contractNumber &&
          tenantOrders.some((o) => o.contractData?.contractNumber === contractMeta.contractNumber)));

    if (contractMeta && !standaloneMatched) {
      const isSigned = Boolean(contractMeta.clientSignatureDataUrl);
      const verificationStatus: TenantContractEntry['verificationStatus'] = isSigned
        ? contractMeta.verificationStatus || 'pending_verification'
        : 'unsigned';
      contractEntries.push({
        key: `tenant:${resolvedTenantId}`,
        order: null,
        contractData: contractMeta,
        contractNumber:
          contractMeta.contractNumber || `MCD/PNW/${resolvedTenantId.toUpperCase()}/2026`,
        verificationStatus,
        isSigned,
        isLocked: isSigned && verificationStatus !== 'rejected',
        signedAt: contractMeta.clientSignedAt,
      });
    }

    if (contractEntries.length === 0) {
      contractEntries.push({
        key: `tenant:${resolvedTenantId}`,
        order: null,
        contractData: null,
        contractNumber: `MCD/PNW/${resolvedTenantId.toUpperCase()}/2026`,
        verificationStatus: 'unsigned',
        isSigned: false,
        isLocked: false,
      });
    }

    const signedArchiveCount = contractEntries.filter((e) => e.isLocked).length;
    const pendingVerifyCount = contractEntries.filter(
      (e) => e.verificationStatus === 'pending_verification'
    ).length;
    const verifiedCount = contractEntries.filter((e) => e.verificationStatus === 'verified').length;
    const actionNeededCount = contractEntries.filter(
      (e) => e.verificationStatus === 'unsigned' || e.verificationStatus === 'rejected'
    ).length;

    const effectiveViewMode: 'archive' | 'detail' =
      contractViewMode === 'auto'
        ? signedArchiveCount > 0
          ? 'archive'
          : 'detail'
        : contractViewMode;

    const activeEntry =
      contractEntries.find((e) => e.key === activeContractKey) ||
      (selectedContractOrderId
        ? contractEntries.find((e) => e.order?.id === selectedContractOrderId)
        : undefined) ||
      contractEntries.find((e) => !e.isLocked) ||
      contractEntries[0];

    const VERIFICATION_BADGES: Record<
      TenantContractEntry['verificationStatus'],
      { label: string; className: string }
    > = {
      unsigned: {
        label: 'Belum Ditandatangani',
        className: 'bg-[#FFFBE6] text-[#AD6800] border-[#FFE58F]',
      },
      pending_verification: {
        label: 'Menunggu Verifikasi Super Admin',
        className: 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]',
      },
      verified: {
        label: 'Terverifikasi & Sah (Arsip)',
        className: 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]',
      },
      rejected: {
        label: 'Ditolak — Perlu TTD Ulang',
        className: 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]',
      },
    };

    const openContractEntry = (entry: TenantContractEntry) => {
      setActiveContractKey(entry.key);
      if (entry.order?.id) setSelectedContractOrderId(entry.order.id);
      setContractOwnerName(entry.contractData?.ownerName || '');
      setContractBusinessName(entry.contractData?.businessName || '');
      setContractBusinessField(entry.contractData?.businessField || 'Wedding Decoration & Make Up Artist');
      setContractWhatsapp(entry.contractData?.whatsappNumber || '');
      setContractSignatureDraft('');
      setIsEditingSignature(false);
      setContractBanner(null);
      setContractViewMode('detail');
    };

    // ARCHIVE LIST VIEW (Default once any contract is signed & locked)
    if (effectiveViewMode === 'archive') {
      return (
        <div className="max-w-6xl space-y-5">
          {/* Header & Owner Signing Link Banner */}
          <div className="bg-white p-5 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Archive className="w-4 h-4 text-[#1677FF]" />
                  <h2 className="text-base font-bold text-slate-900">
                    Arsip Kontrak Kerja Sama &amp; Verifikasi
                  </h2>
                </div>
                <p className="text-xs text-slate-600">
                  Kontrak yang telah ditandatangani secara digital otomatis dikunci menjadi arsip dan masuk ke proses verifikasi Super Admin.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyOwnerLink('header')}
                  className="h-9 px-3.5 rounded-lg border border-[#91CAFF] bg-[#E6F4FF] hover:bg-[#BAE0FF] text-[#1677FF] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedOwnerLinkKey === 'header' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#389E0D]" />
                      <span className="text-[#389E0D]">Link TTD Owner Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Salin Link Tanda Tangan Owner</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={loadSubscriptionData}
                  disabled={isLoading}
                  className="h-9 px-3 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Muat Ulang</span>
                </button>
              </div>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                <div className="text-[11px] font-medium text-slate-500">Total Kontrak Tenant</div>
                <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                  {contractEntries.length}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#E6F4FF]/70 border border-[#91CAFF]/70">
                <div className="text-[11px] font-medium text-[#0958D9]">Menunggu Verifikasi</div>
                <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                  {pendingVerifyCount}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#F6FFED] border border-[#B7EB8F]">
                <div className="text-[11px] font-medium text-[#389E0D]">Sah &amp; Terverifikasi</div>
                <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                  {verifiedCount}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FFFBE6] border border-[#FFE58F]">
                <div className="text-[11px] font-medium text-[#AD6800]">Perlu TTD / Ditolak</div>
                <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                  {actionNeededCount}
                </div>
              </div>
            </div>
          </div>

          {contractBanner && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                contractBanner.type === 'ok'
                  ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                  : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
              }`}
            >
              <div className="flex items-center gap-2">
                {contractBanner.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-[#CF1322] shrink-0" />
                )}
                <span>{contractBanner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setContractBanner(null)}
                className="opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Archive Table */}
          <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-slate-800">
                <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5">Nomor Kontrak</th>
                    <th className="p-3.5">Paket &amp; Referensi</th>
                    <th className="p-3.5">Pemilik &amp; Tanggal TTD</th>
                    <th className="p-3.5">Status Verifikasi</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {contractEntries.map((entry) => {
                    const vBadge = VERIFICATION_BADGES[entry.verificationStatus];
                    return (
                      <tr key={entry.key} className="hover:bg-[#FAFAFA] align-top">
                        <td className="p-3.5 whitespace-nowrap">
                          <div className="font-mono font-bold text-[#0F2942] text-xs flex items-center gap-1.5">
                            {entry.isLocked && (
                              <Lock className="w-3.5 h-3.5 text-[#389E0D] shrink-0" />
                            )}
                            <span>{entry.contractNumber}</span>
                          </div>
                          {entry.contractData?.signatureHash && (
                            <div className="font-mono text-[10.5px] text-slate-500 mt-0.5">
                              {entry.contractData.signatureHash}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5">
                          <div className="font-semibold text-slate-900">
                            {entry.order
                              ? `${entry.order.serviceName} (${entry.order.durationCount || 1} ${getCycleUnitLabel(
                                  entry.order.billingCycle
                                )})`
                              : 'Kontrak Kerja Sama Platform'}
                          </div>
                          {entry.order && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Invoice: <span className="font-mono">{entry.order.invoiceCode}</span> &bull; Rp{' '}
                              {entry.order.amount.toLocaleString('id-ID')}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 text-xs">
                          <div className="font-semibold text-slate-900">
                            {entry.contractData?.ownerName || currentUser.name || '-'}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {entry.signedAt ? `TTD ${formatDateId(entry.signedAt)}` : 'Menunggu TTD Owner'}
                          </div>
                        </td>
                        <td className="p-3.5 space-y-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${vBadge.className}`}
                          >
                            {entry.verificationStatus === 'verified' ? (
                              <ShieldCheck className="w-3 h-3" />
                            ) : entry.verificationStatus === 'rejected' ? (
                              <XCircle className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>{vBadge.label}</span>
                          </span>
                          {entry.verificationStatus === 'rejected' &&
                            entry.contractData?.rejectionReason && (
                              <div className="text-[11px] text-[#CF1322] max-w-xs">
                                Alasan: {entry.contractData.rejectionReason}
                              </div>
                            )}
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyOwnerLink(entry.key, entry.order?.id)}
                              title="Salin link tanda tangan khusus Owner untuk kontrak ini"
                              className="h-8 px-2.5 rounded-lg border border-[#E6EBF1] bg-white hover:border-[#91CAFF] text-slate-600 hover:text-[#1677FF] text-xs inline-flex items-center gap-1"
                            >
                              {copiedOwnerLinkKey === entry.key ? (
                                <Check className="w-3.5 h-3.5 text-[#389E0D]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span className="hidden sm:inline">
                                {copiedOwnerLinkKey === entry.key ? 'Tersalin' : 'Link Owner'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openContractEntry(entry)}
                              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                                entry.isLocked
                                  ? 'bg-[#FAFAFA] border border-[#E6EBF1] hover:border-[#1677FF] text-slate-700 hover:text-[#1677FF]'
                                  : 'bg-[#0F766E] hover:bg-[#0D5F59] text-white shadow-xs'
                              }`}
                            >
                              {entry.isLocked ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Lihat Detail</span>
                                </>
                              ) : (
                                <>
                                  <PenTool className="w-3.5 h-3.5" />
                                  <span>
                                    {entry.verificationStatus === 'rejected'
                                      ? 'TTD Ulang'
                                      : 'Tandatangani'}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    // DETAIL ARCHIVE (READ-ONLY) OR INITIAL OWNER SIGNING VIEW
    const contractOrder = activeEntry.order;
    const savedContract = activeEntry.contractData;
    const isLockedArchive = activeEntry.isLocked;
    const verificationStatus = activeEntry.verificationStatus;
    const vBadge = VERIFICATION_BADGES[verificationStatus];
    const showOwnerSigningPad = !isLockedArchive && canCheckout;

    const effectiveOwnerName =
      contractOwnerName || savedContract?.ownerName || currentUser.name || '';
    const effectiveBusinessName =
      contractBusinessName ||
      savedContract?.businessName ||
      currentTenant?.name ||
      'AURA ATELIER';
    const effectiveBusinessField =
      contractBusinessField ||
      savedContract?.businessField ||
      'Wedding Decoration & Make Up Artist';
    const effectiveWhatsapp =
      contractWhatsapp || savedContract?.whatsappNumber || currentUser.whatsapp || '';

    const contractNumber = activeEntry.contractNumber;
    const contractDisplayDate = formatDateId(
      savedContract?.clientSignedAt ||
        contractOrder?.confirmedAt ||
        contractOrder?.createdAt ||
        new Date().toISOString()
    );

    const dualSamplePlan =
      services.find((s) => getPlanPricingBreakdown(s).hasDualPricing) || null;
    const monthlySamplePlan =
      dualSamplePlan ||
      services.find((s) => getPlanPricingBreakdown(s).monthlyPrice > 0) ||
      services[0] ||
      null;
    const yearlySamplePlan =
      dualSamplePlan ||
      services.find((s) => getPlanPricingBreakdown(s).yearlyPrice > 0) ||
      services[1] ||
      null;
    const monthlySamplePricing = monthlySamplePlan
      ? getPlanPricingBreakdown(monthlySamplePlan)
      : null;
    const yearlySamplePricing = yearlySamplePlan
      ? getPlanPricingBreakdown(yearlySamplePlan)
      : null;
    const monthlyUnit = monthlySamplePricing?.monthlyPrice || 89000;
    const monthlyMin = monthlySamplePricing?.monthlyMin || 6;
    const monthlyMinTotal = monthlyUnit * monthlyMin;
    const monthlyYearlyCompare = monthlyUnit * 12;
    const yearlyUnit = yearlySamplePricing?.yearlyPrice || 849000;
    const yearlySavings = Math.max(0, monthlyYearlyCompare - yearlyUnit);

    const clientSigUrl = savedContract?.clientSignatureDataUrl || '';
    const providerSigUrl =
      savedContract?.providerSignatureDataUrl || platformBilling.providerSignatureDataUrl || '';

    const handleSaveDigitalSignature = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canCheckout || isLockedArchive) return;
      const sigToSave = contractSignatureDraft;
      if (!effectiveOwnerName.trim()) {
        setContractBanner({ type: 'err', text: 'Nama pemilik wajib diisi terlebih dahulu.' });
        return;
      }
      if (!sigToSave) {
        setContractBanner({
          type: 'err',
          text: 'Silakan bubuhkan tanda tangan digital pada kotak yang tersedia sebelum menyimpan.',
        });
        return;
      }

      const ok = await confirm({
        title: 'Simpan Tanda Tangan & Ajukan Verifikasi Kontrak?',
        description: 'Tanda tangan digital Owner akan dikunci ke Arsip dan diajukan untuk verifikasi Super Admin.',
        confirmLabel: 'Ya, Simpan',
        cancelLabel: 'Tidak',
        variant: 'primary',
      });
      if (!ok) return;

      setIsSigningContract(true);
      setContractBanner(null);
      try {
        const res = await fetch('/api/tenant/subscription-contract/sign', {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({
            tenantId: resolvedTenantId,
            orderId: contractOrder?.id,
            contractNumber,
            ownerName: effectiveOwnerName.trim(),
            businessName: effectiveBusinessName.trim(),
            businessField: effectiveBusinessField.trim(),
            whatsappNumber: effectiveWhatsapp.trim(),
            clientSignatureDataUrl: sigToSave,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = String(data?.error || 'Gagal menyimpan tanda tangan digital kontrak.');
          setContractBanner({
            type: 'err',
            text: msg,
          });
          toast.error(msg);
          return;
        }
        if (data?.contract) {
          setContractMeta(data.contract as SubscriptionContractSignature);
        }
        if (data?.order) {
          const updatedOrder = data.order as TenantSubscriptionOrder;
          setTenantOrders((prev) =>
            prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
          );
          setActiveContractKey(`order:${updatedOrder.id}`);
        } else {
          setActiveContractKey(`tenant:${resolvedTenantId}`);
        }
        setIsEditingSignature(false);
        setContractSignatureDraft('');
        setContractViewMode('detail');
        const okMsg =
          'Kontrak berhasil ditandatangani Owner & dikunci ke Arsip. Saat ini menunggu proses verifikasi Super Admin.';
        setContractBanner({
          type: 'ok',
          text: okMsg,
        });
        toast.success('Tanda tangan digital kontrak berhasil disimpan.');
      } catch {
        const msg = 'Terjadi kesalahan jaringan saat menyimpan tanda tangan digital kontrak.';
        setContractBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
      } finally {
        setIsSigningContract(false);
      }
    };

    return (
      <div className="max-w-6xl space-y-5">
        {/* Top Controls (Hidden on Print) */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E6EBF1] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="w-4 h-4 text-[#1677FF]" />
              <h2 className="text-base font-bold text-slate-900">
                {isLockedArchive
                  ? 'Detail Arsip Kontrak Kerja Sama (Terkunci)'
                  : 'Penandatanganan Kontrak Kerja Sama Khusus Owner'}
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${vBadge.className}`}
              >
                {verificationStatus === 'verified' ? (
                  <ShieldCheck className="w-3 h-3" />
                ) : verificationStatus === 'rejected' ? (
                  <XCircle className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                <span>{vBadge.label}</span>
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {isLockedArchive
                ? 'Dokumen ini telah ditandatangani secara digital dan tersimpan sebagai arsip tetap.'
                : `Silakan lengkapi identitas dan bubuhkan tanda tangan digital Owner bisnis untuk diajukan ke verifikasi Super Admin.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(signedArchiveCount > 0 || contractEntries.length > 1) && (
              <button
                type="button"
                onClick={() => {
                  setContractBanner(null);
                  setContractViewMode('archive');
                }}
                className="h-9 px-3 bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-slate-700 hover:text-[#1677FF] rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Arsip Kontrak</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCopyOwnerLink('detail', contractOrder?.id)}
              className="h-9 px-3 border border-[#91CAFF] bg-[#E6F4FF] hover:bg-[#BAE0FF] text-[#1677FF] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {copiedOwnerLinkKey === 'detail' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#389E0D]" />
                  <span className="text-[#389E0D]">Link Tersalin</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Salin Link TTD Owner</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-9 px-3.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / PDF</span>
            </button>
          </div>
        </div>

        {/* Archive / Verification Status Info Banner */}
        {isLockedArchive && (
          <div
            className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:hidden ${
              verificationStatus === 'verified'
                ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                : 'bg-[#E6F4FF] border-[#91CAFF] text-[#0958D9]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {verificationStatus === 'verified' ? (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#389E0D]" />
              ) : (
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#1677FF]" />
              )}
              <div>
                <div className="font-bold">
                  {verificationStatus === 'verified'
                    ? 'Kontrak Telah Diverifikasi & Sah oleh Super Admin'
                    : 'Kontrak Terkunci dalam Arsip — Menunggu Verifikasi Super Admin'}
                </div>
                <div className="text-[11px] opacity-90 mt-0.5">
                  {verificationStatus === 'verified'
                    ? `Disahkan oleh ${savedContract?.verifiedBy || 'Super Admin'} pada ${formatDateId(
                        savedContract?.verifiedAt
                      )}.${
                        savedContract?.verificationNotes
                          ? ` Catatan: ${savedContract.verificationNotes}`
                          : ''
                      }`
                    : 'Tanda tangan Owner sudah tercatat dan tidak dapat diubah. Super Admin akan memeriksa serta mengesahkan kontrak melalui menu List Kontrak.'}
                </div>
              </div>
            </div>
          </div>
        )}

        {verificationStatus === 'rejected' && savedContract?.rejectionReason && (
          <div className="p-4 rounded-xl border border-[#FFA39E] bg-[#FFF1F0] text-[#A8071A] text-xs flex items-start gap-2.5 print:hidden">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#CF1322]" />
            <div>
              <div className="font-bold">
                Pengajuan Kontrak Ditolak Super Admin — Silakan Lakukan Tanda Tangan Ulang
              </div>
              <div className="text-[11px] mt-0.5">
                Alasan penolakan: <strong>{savedContract.rejectionReason}</strong>
              </div>
            </div>
          </div>
        )}

        {contractBanner && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 print:hidden ${
              contractBanner.type === 'ok'
                ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
            }`}
          >
            <div className="flex items-center gap-2">
              {contractBanner.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[#CF1322] shrink-0" />
              )}
              <span>{contractBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setContractBanner(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Official Contract Document Sheet */}
        <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs p-6 sm:p-10 space-y-8 text-xs text-slate-700 leading-relaxed print:border-0 print:shadow-none print:p-0">
          {/* Header Letterhead (Matches PDF Page 1) */}
          <div className="text-center space-y-2 pb-4">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-wide text-[#0F2942]">
              {providerName}
            </h1>
            <div className="text-[11px] font-semibold tracking-widest uppercase text-slate-500">
              {providerTagline}
            </div>
            <div className="h-[2px] w-full bg-[#C9A24B]/80 my-3" />
            <div className="pt-2">
              <div className="text-base sm:text-lg font-extrabold text-[#0F2942] uppercase tracking-wide">
                SURAT PENAWARAN &amp; KONTRAK KERJA SAMA
              </div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500 mt-0.5">
                PEMBUATAN WEBSITE &amp; SISTEM BOOKING ONLINE
              </div>
            </div>
            <div className="pt-3">
              <div className="text-xl sm:text-2xl font-extrabold text-[#0F766E] uppercase tracking-wide">
                {effectiveBusinessName}
              </div>
              <div className="text-[11px] text-slate-500">
                {effectiveBusinessField} Booking System
              </div>
            </div>
          </div>

          {/* Keterangan Identitas Table */}
          <div className="border border-[#D9E2EC] rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#0F2942] text-white uppercase tracking-wider text-[11px]">
                  <th className="p-3 w-44">Keterangan</th>
                  <th className="p-3">Identitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBF1]">
                <tr>
                  <td className="p-3 font-medium text-slate-600 bg-[#F8FAFC]">Nomor Kontrak</td>
                  <td className="p-3 font-mono font-semibold text-slate-900">{contractNumber}</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-600 bg-[#F8FAFC]">Tanggal</td>
                  <td className="p-3 text-slate-900">{contractDisplayDate}</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-600 bg-[#F8FAFC]">Ditujukan kepada</td>
                  <td className="p-3 text-slate-900 font-medium">
                    {effectiveOwnerName} — Pemilik {effectiveBusinessName}
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium text-slate-600 bg-[#F8FAFC]">Penyedia layanan</td>
                  <td className="p-3 text-slate-900 font-medium">{providerName}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Opening Letter */}
          <div className="space-y-3">
            <div className="font-bold text-[#0F766E] text-sm">Dengan hormat,</div>
            <p>
              Seiring dengan perkembangan bisnis di era digital, kehadiran website profesional menjadi salah satu kebutuhan penting untuk membangun citra usaha, meningkatkan kepercayaan pelanggan, serta mempermudah proses pemasaran dan pemesanan layanan.
            </p>
            <p>
              Melalui dokumen penawaran dan perjanjian kerja sama ini, <strong>{providerName}</strong> menyediakan platform website profesional untuk <strong>{effectiveBusinessName}</strong> yang dirancang guna mendukung kebutuhan operasional bisnis <strong>{effectiveBusinessField}</strong> milik <strong>{effectiveOwnerName}</strong>.
            </p>
            <p>
              Platform ini menjadi identitas digital resmi sehingga calon pelanggan dapat melihat layanan, katalog paket, galeri portofolio, serta mengajukan pemesanan secara online dalam satu sistem terintegrasi.
            </p>
          </div>

          {/* 01. TUJUAN DAN MANFAAT WEBSITE */}
          <section className="space-y-2.5">
            <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
              01. TUJUAN DAN MANFAAT WEBSITE
            </h4>
            <ul className="space-y-1.5 list-none">
              <li>
                <strong>Meningkatkan profesionalitas bisnis.</strong> Memiliki website resmi sebagai identitas digital untuk meningkatkan kepercayaan calon pelanggan.
              </li>
              <li>
                <strong>Mempermudah akses informasi.</strong> Calon pelanggan dapat melihat layanan, pilihan paket, harga, dan portofolio tanpa harus menunggu balasan manual admin.
              </li>
              <li>
                <strong>Mempermudah proses pemesanan.</strong> Pelanggan dapat mengajukan booking secara lebih praktis melalui website.
              </li>
              <li>
                <strong>Memperluas pemasaran.</strong> Website dapat diakses kapan saja melalui internet untuk menjangkau calon pelanggan lebih luas.
              </li>
              <li>
                <strong>Menampilkan portofolio.</strong> Hasil pekerjaan dan layanan terbaik bisnis Anda dapat ditampilkan dalam galeri digital yang menarik.
              </li>
            </ul>
          </section>

          {/* 02. FITUR DAN FASILITAS */}
          <section className="space-y-3">
            <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
              02. FITUR DAN FASILITAS {effectiveBusinessName.toUpperCase()}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="font-bold text-[#0F766E]">A. Company Profile</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-600">
                  <li>Halaman utama dengan desain profesional.</li>
                  <li>Profil, keunggulan usaha, kontak, dan media sosial bisnis.</li>
                </ul>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">B. Katalog Layanan</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-600">
                  <li>Daftar paket layanan bisnis lengkap.</li>
                  <li>Informasi harga, detail, foto, dan deskripsi tiap paket.</li>
                </ul>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">C. Galeri Portofolio</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-600">
                  <li>Dokumentasi hasil pekerjaan &amp; riasan/dekorasi.</li>
                  <li>Galeri foto untuk meningkatkan kepercayaan klien.</li>
                </ul>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">D. Sistem Booking Online</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-600">
                  <li>Formulir pengajuan pemesanan &amp; invoice otomatis.</li>
                  <li>Input nama, WhatsApp, layanan, tanggal, lokasi acara, &amp; catatan.</li>
                </ul>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">E. Integrasi WhatsApp</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-600">
                  <li>Tombol komunikasi langsung &amp; notifikasi pesan otomatis.</li>
                </ul>
              </div>
              <div>
                <div className="font-bold text-[#0F766E]">F. Dashboard Pengelolaan</div>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-600">
                  <li>Pembaruan konten, Sales Order, Booking List, Invoice &amp; Kas/Bank.</li>
                </ul>
              </div>
            </div>
            <div>
              <div className="font-bold text-[#0F766E]">G. Desain Responsif</div>
              <p className="text-slate-600 mt-0.5">
                Tampilan menyesuaikan smartphone, tablet, dan komputer dengan navigasi modern. Konfirmasi ketersediaan jadwal, kesepakatan harga, dan persetujuan akhir pemesanan tetap dilakukan oleh {effectiveOwnerName} selaku pemilik {effectiveBusinessName}.
              </p>
            </div>
          </section>

          {/* 03. FASILITAS DOMAIN DAN HOSTING */}
          <section className="space-y-2.5">
            <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
              03. FASILITAS DOMAIN DAN HOSTING
            </h4>
            <p>
              Setiap paket layanan sudah termasuk fasilitas domain dan hosting standar selama masa berlangganan berlangsung:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              <li>Registrasi &amp; pengaturan satu nama domain standar untuk {effectiveBusinessName} (saat ini: <strong className="text-slate-800">{currentTenant?.primaryDomain || 'menunggu konfigurasi domain'}</strong>).</li>
              <li>Hosting website, instalasi, publikasi, pengaturan keamanan dasar (SSL/HTTPS), serta dukungan teknis selama masa layanan aktif.</li>
            </ul>
            <p className="text-[11px] italic text-slate-500">
              Catatan: Domain premium atau ekstensi khusus di luar alokasi standar paket dapat dikenakan biaya tambahan setelah diinformasikan dan disetujui klien.
            </p>
          </section>

          {/* 04. PENAWARAN HARGA DAN PAKET BERLANGGANAN */}
          <section className="space-y-3">
            <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
              04. PENAWARAN HARGA DAN PAKET BERLANGGANAN
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-[#D9E2EC] rounded-lg overflow-hidden">
              <div className="bg-white">
                <div className="bg-[#0F2942] text-white font-bold uppercase px-4 py-2.5 text-[11px]">
                  {monthlySamplePlan?.name ? `${monthlySamplePlan.name} — Bulanan` : 'Paket Bulanan'}
                </div>
                <div className="p-4 space-y-2">
                  <div className="text-lg font-extrabold text-slate-900 font-mono">
                    Rp {monthlyUnit.toLocaleString('id-ID')} <span className="text-xs font-normal text-slate-500">/ bulan</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Minimal berlangganan <strong>{monthlyMin} bulan</strong> (Total minimal{' '}
                    <strong>Rp {monthlyMinTotal.toLocaleString('id-ID')}</strong>). Termasuk website, sistem booking, domain dan hosting standar.
                  </p>
                </div>
              </div>

              <div className="bg-white border-t sm:border-t-0 sm:border-l border-[#D9E2EC]">
                <div className="bg-[#0F766E] text-white font-bold uppercase px-4 py-2.5 text-[11px]">
                  {yearlySamplePlan?.name
                    ? `${yearlySamplePlan.name} — Tahunan (Pilihan Hemat)`
                    : 'Paket Tahunan — Pilihan Hemat'}
                </div>
                <div className="p-4 space-y-2">
                  <div className="text-lg font-extrabold text-slate-900 font-mono">
                    Rp {yearlyUnit.toLocaleString('id-ID')} <span className="text-xs font-normal text-slate-500">/ tahun</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Masa layanan 12 bulan (setara{' '}
                    <strong>Rp {Math.round(yearlyUnit / 12).toLocaleString('id-ID')} / bulan</strong>). Termasuk website, sistem booking, domain dan hosting standar, konfigurasi, aktivasi, serta dukungan teknis dasar.
                  </p>
                </div>
              </div>
            </div>

            {yearlySavings > 0 && (
              <div className="border border-[#D9E2EC] rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0F2942] text-white uppercase text-[11px]">
                    <tr>
                      <th className="p-2.5">Perbandingan Biaya 12 Bulan</th>
                      <th className="p-2.5 text-right">Biaya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EBF1]">
                    <tr>
                      <td className="p-2.5">Jika paket bulanan selama 12 bulan (12 &times; Rp {monthlyUnit.toLocaleString('id-ID')})</td>
                      <td className="p-2.5 text-right font-mono">
                        Rp {monthlyYearlyCompare.toLocaleString('id-ID')}
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5">Jika paket tahunan sekaligus (12 bulan)</td>
                      <td className="p-2.5 text-right font-mono">
                        Rp {yearlyUnit.toLocaleString('id-ID')}
                      </td>
                    </tr>
                    <tr className="bg-[#F0FDF4] font-bold text-[#0F766E]">
                      <td className="p-2.5">
                        Total Penghematan Tahunan (Hemat{' '}
                        {monthlyYearlyCompare > 0
                          ? Math.round((yearlySavings / monthlyYearlyCompare) * 100)
                          : 0}
                        %)
                      </td>
                      <td className="p-2.5 text-right font-mono">
                        Rp {yearlySavings.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {contractOrder && (
              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <div className="text-[11px] text-slate-500">Kontrak Aktif</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {contractOrder.serviceName} ({contractOrder.durationCount || 1}{' '}
                    {getCycleUnitLabel(contractOrder.billingCycle)})
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Nilai Kontrak Total</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    Rp {contractOrder.amount.toLocaleString('id-ID')}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Sudah Dibayar</div>
                  <div className="font-mono font-bold text-[#389E0D] mt-0.5">
                    Rp {(contractOrder.paidAmount || 0).toLocaleString('id-ID')}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Sisa Kewajiban / Status</div>
                  <div className="font-mono font-bold text-[#1677FF] mt-0.5">
                    Rp {(contractOrder.remainingAmount ?? contractOrder.amount).toLocaleString('id-ID')}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 05. KETENTUAN PEMBAYARAN DAN AKTIVASI */}
          <section className="space-y-2.5">
            <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
              05. KETENTUAN PEMBAYARAN DAN AKTIVASI
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              <li>
                Klien dapat membayar uang muka (Down Payment/DP) minimal <strong>{dpPercentage}%</strong> dari total nilai paket sebelum pengaturan domain/sistem dilakukan.
              </li>
              <li>
                Setelah DP terkonfirmasi, tenant memasuki sesi <strong>Trial {trialDays} Hari</strong> sementara sisa pembayaran wajib dilunasi agar layanan penuh teraktifkan sesuai masa kontrak.
              </li>
              <li>
                Masa aktif paket penuh dihitung sejak tanggal pelunasan (atau pembayaran lunas 100%) resmi dikonfirmasi aktif.
              </li>
              <li>
                Klien bertanggung jawab menyediakan materi usaha seperti logo, foto portofolio, daftar paket, harga, dan nomor WhatsApp aktif.
              </li>
            </ul>

            <div className="border border-[#D9E2EC] rounded-lg overflow-hidden mt-2">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0F2942] text-white uppercase text-[11px]">
                  <tr>
                    <th className="p-2.5">Simulasi Pembayaran</th>
                    <th className="p-2.5 text-right">
                      Paket {monthlyMin} Bulan
                    </th>
                    <th className="p-2.5 text-right">Paket Tahunan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EBF1]">
                  <tr>
                    <td className="p-2.5 font-medium">Total harga paket</td>
                    <td className="p-2.5 text-right font-mono">
                      Rp {monthlyMinTotal.toLocaleString('id-ID')}
                    </td>
                    <td className="p-2.5 text-right font-mono">
                      Rp {yearlyUnit.toLocaleString('id-ID')}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-medium">DP minimal {dpPercentage}%</td>
                    <td className="p-2.5 text-right font-mono">
                      Rp {Math.round((monthlyMinTotal * dpPercentage) / 100).toLocaleString('id-ID')}
                    </td>
                    <td className="p-2.5 text-right font-mono">
                      Rp {Math.round((yearlyUnit * dpPercentage) / 100).toLocaleString('id-ID')}
                    </td>
                  </tr>
                  <tr className="bg-[#F8FAFC] font-semibold">
                    <td className="p-2.5">Sisa pelunasan sebelum aktif penuh</td>
                    <td className="p-2.5 text-right font-mono">
                      Rp {(monthlyMinTotal - Math.round((monthlyMinTotal * dpPercentage) / 100)).toLocaleString('id-ID')}
                    </td>
                    <td className="p-2.5 text-right font-mono">
                      Rp {(yearlyUnit - Math.round((yearlyUnit * dpPercentage) / 100)).toLocaleString('id-ID')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 06 - 08. KETENTUAN PENGGUNAAN, PERPANJANGAN & TAMBAHAN */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="space-y-2">
              <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
                06. KETENTUAN PENGGUNAAN &amp; AKTIVITAS
              </h4>
              <ul className="list-disc pl-5 space-y-1 text-slate-600">
                <li>Klien diharapkan menggunakan dan mengelola website secara aktif (login dashboard, update layanan/foto/harga/booking).</li>
                <li>Apabila tidak terdapat aktivitas selama 3 (tiga) bulan berturut-turut, sistem berhak melakukan penangguhan otomatis dengan pemberitahuan terlebih dahulu.</li>
                <li>Reaktivasi dapat dilakukan setelah verifikasi bersama {providerName}.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
                07. PERPANJANGAN &amp; PENGHENTIAN LAYANAN
              </h4>
              <ul className="list-disc pl-5 space-y-1 text-slate-600">
                <li>Masa berlangganan dihitung sejak website resmi diaktifkan ({subscribedLabel} s/d {expiresLabel}).</li>
                <li>Perpanjangan dilakukan sebelum masa berlaku berakhir mengikuti ketentuan harga yang berlaku.</li>
                <li>Pembayaran yang telah digunakan untuk pengerjaan dan penyediaan layanan tidak dapat diminta kembali, kecuali disepakati tertulis.</li>
              </ul>
            </section>
          </div>

          <section className="space-y-2">
            <h4 className="text-sm font-extrabold text-[#0F2942] tracking-wide">
              08. KETENTUAN TAMBAHAN &amp; PENUTUP
            </h4>
            <p className="text-slate-600">
              Klien bertanggung jawab atas kebenaran materi dan konten yang dipublikasikan serta tidak menggunakan layanan untuk kegiatan yang melanggar hukum. Perubahan desain besar atau penambahan modul khusus di luar fasilitas standar akan diinformasikan biayanya dan wajib mendapat persetujuan klien terlebih dahulu.
            </p>
            <p className="text-slate-600">
              Hormat kami, <strong>{providerName}</strong> — <em>Your Business, Our Digital Solution.</em>
            </p>
          </section>

          {/* LEMBAR PERSETUJUAN KERJA SAMA & TANDA TANGAN DIGITAL */}
          <form
            onSubmit={handleSaveDigitalSignature}
            className="pt-6 border-t-2 border-[#0F2942] space-y-6"
          >
            <div className="text-center space-y-1">
              <h3 className="text-lg font-extrabold text-[#0F2942] uppercase tracking-wide">
                LEMBAR PERSETUJUAN KERJA SAMA
              </h3>
              <div className="text-xs font-semibold text-[#0F766E]">
                {effectiveBusinessName.toUpperCase()} &times; {providerName}
              </div>
              <p className="text-[11px] text-slate-600 max-w-2xl mx-auto pt-1">
                Dengan menandatangani lembar persetujuan ini secara digital, pihak klien menyatakan telah membaca, memahami, dan menyetujui seluruh isi penawaran serta ketentuan layanan yang disampaikan oleh {providerName}.
              </p>
            </div>

            {/* A. IDENTITAS KLIEN */}
            <div className="space-y-2">
              <div className="font-extrabold text-[#0F2942] text-xs uppercase tracking-wide">
                A. IDENTITAS KLIEN
              </div>
              <div className="border border-[#D9E2EC] rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0F2942] text-white uppercase text-[11px]">
                    <tr>
                      <th className="p-2.5 w-48">Keterangan</th>
                      <th className="p-2.5">Identitas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EBF1]">
                    <tr>
                      <td className="p-2.5 font-medium bg-[#F8FAFC] text-slate-600">Nama Pemilik *</td>
                      <td className="p-2">
                        {showOwnerSigningPad ? (
                          <input
                            type="text"
                            required
                            value={effectiveOwnerName}
                            onChange={(e) => setContractOwnerName(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded bg-white text-slate-900 font-medium focus:outline-none focus:border-[#1677FF] print:border-0 print:p-0"
                          />
                        ) : (
                          <span className="font-semibold text-slate-900 px-1">{effectiveOwnerName}</span>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-medium bg-[#F8FAFC] text-slate-600">Nama Website / Aplikasi *</td>
                      <td className="p-2">
                        {showOwnerSigningPad ? (
                          <input
                            type="text"
                            required
                            value={effectiveBusinessName}
                            onChange={(e) => setContractBusinessName(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded bg-white text-slate-900 font-medium focus:outline-none focus:border-[#1677FF] print:border-0 print:p-0"
                          />
                        ) : (
                          <span className="font-semibold text-slate-900 px-1">{effectiveBusinessName}</span>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-medium bg-[#F8FAFC] text-slate-600">Bidang Usaha</td>
                      <td className="p-2">
                        {showOwnerSigningPad ? (
                          <input
                            type="text"
                            value={effectiveBusinessField}
                            onChange={(e) => setContractBusinessField(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded bg-white text-slate-900 focus:outline-none focus:border-[#1677FF] print:border-0 print:p-0"
                          />
                        ) : (
                          <span className="text-slate-800 px-1">{effectiveBusinessField}</span>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-medium bg-[#F8FAFC] text-slate-600">Nomor WhatsApp</td>
                      <td className="p-2">
                        {showOwnerSigningPad ? (
                          <input
                            type="text"
                            value={effectiveWhatsapp}
                            onChange={(e) => setContractWhatsapp(e.target.value)}
                            placeholder="Contoh: 0812xxxxxxxx"
                            className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded bg-white text-slate-900 font-mono focus:outline-none focus:border-[#1677FF] print:border-0 print:p-0"
                          />
                        ) : (
                          <span className="font-mono text-slate-800 px-1">{effectiveWhatsapp || '-'}</span>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* B. PILIHAN PAKET LAYANAN */}
            <div className="space-y-2">
              <div className="font-extrabold text-[#0F2942] text-xs uppercase tracking-wide">
                B. PILIHAN PAKET LAYANAN
              </div>
              <div className="space-y-1.5">
                {services.map((svc) => {
                  const isSelected =
                    contractOrder?.serviceId === svc.id ||
                    activeServiceId === svc.id ||
                    (!activeServiceId &&
                      !contractOrder &&
                      (svc.code || '').toLowerCase() === activePlanCode);
                  const minDur = getMinDuration(svc);
                  return (
                    <div key={svc.id} className="flex items-center gap-2 text-slate-800">
                      <span
                        className={`w-4 h-4 rounded border inline-flex items-center justify-center text-[10px] shrink-0 ${
                          isSelected
                            ? 'bg-[#0F766E] border-[#0F766E] text-white'
                            : 'border-slate-400 bg-white'
                        }`}
                      >
                        {isSelected ? '✓' : ''}
                      </span>
                      <span className={isSelected ? 'font-bold text-slate-900' : ''}>
                        {svc.name} — Rp {svc.defaultPrice.toLocaleString('id-ID')}/
                        {getCycleUnitLabel(svc.billingCycle)} (minimal {minDur}{' '}
                        {getCycleUnitLabel(svc.billingCycle)})
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* C. PERSETUJUAN & TANDA TANGAN DIGITAL */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-[#0F2942] text-xs uppercase tracking-wide">
                    C. PERSETUJUAN &amp; TANDA TANGAN DIGITAL
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Tanggal Persetujuan:{' '}
                    <strong className="text-slate-900">{contractDisplayDate}</strong>
                  </div>
                </div>
                {savedContract?.signatureHash && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono text-[11px] font-semibold ${
                      verificationStatus === 'verified'
                        ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                        : 'bg-[#E6F4FF] border-[#91CAFF] text-[#0958D9]'
                    }`}
                  >
                    {verificationStatus === 'verified' ? (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {verificationStatus === 'verified'
                        ? `Terverifikasi Sah: ${savedContract.signatureHash}`
                        : `Terkunci di Arsip: ${savedContract.signatureHash}`}
                    </span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {/* PIHAK KLIEN SIGNATURE */}
                <div className="p-4 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] flex flex-col justify-between space-y-3">
                  <div className="text-center space-y-0.5">
                    <div className="font-bold uppercase tracking-wider text-[11px] text-slate-600">
                      PIHAK KLIEN (KHUSUS OWNER)
                    </div>
                    <div className="font-semibold text-slate-900">{effectiveOwnerName}</div>
                  </div>

                  {showOwnerSigningPad ? (
                    <div className="space-y-3 print:hidden">
                      <DigitalSignaturePad
                        value={contractSignatureDraft}
                        onChange={setContractSignatureDraft}
                        height={150}
                        signerHint={`Gambar tanda tangan digital ${effectiveOwnerName}`}
                      />
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="submit"
                          disabled={isSigningContract}
                          className="h-9 px-4 bg-[#0F766E] hover:bg-[#0D5F59] disabled:opacity-60 text-white rounded-lg font-semibold inline-flex items-center gap-1.5 shadow-xs"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          <span>
                            {isSigningContract
                              ? 'Menyimpan...'
                              : 'Simpan & Ajukan Verifikasi'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center space-y-2 py-2">
                      {clientSigUrl ? (
                        <>
                          <div className="bg-white border border-[#E6EBF1] rounded-lg px-4 py-2 flex items-center justify-center min-h-[100px] w-full">
                            <img
                              src={clientSigUrl}
                              alt={`Tanda Tangan Digital ${effectiveOwnerName}`}
                              className="max-h-24 w-auto object-contain"
                            />
                          </div>
                          <div className="text-[10.5px] text-[#389E0D] font-medium text-center flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            <span>
                              Ditandatangani digital pada {formatDateId(savedContract?.clientSignedAt)} (Arsip Terkunci)
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="h-24 w-full border-b border-slate-400 flex items-end justify-center pb-2 text-slate-400 italic text-[11px]">
                          Menunggu tanda tangan digital Owner bisnis
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#E6EBF1] text-center text-[11px] font-semibold text-slate-700">
                    {effectiveOwnerName} — {effectiveBusinessName}
                  </div>
                </div>

                {/* PENYEDIA LAYANAN SIGNATURE */}
                <div className="p-4 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] flex flex-col justify-between space-y-3">
                  <div className="text-center space-y-0.5">
                    <div className="font-bold uppercase tracking-wider text-[11px] text-slate-600">
                      PENYEDIA LAYANAN
                    </div>
                    <div className="font-semibold text-slate-900">{providerName}</div>
                  </div>

                  <div className="flex flex-col items-center space-y-2 py-2">
                    {providerSigUrl ? (
                      <>
                        <div className="bg-white border border-[#E6EBF1] rounded-lg px-4 py-2 flex items-center justify-center min-h-[100px] w-full">
                          <img
                            src={providerSigUrl}
                            alt={`Tanda Tangan Digital ${providerName}`}
                            className="max-h-24 w-auto object-contain"
                          />
                        </div>
                        <div className="text-[10.5px] text-[#0F766E] font-medium text-center">
                          {verificationStatus === 'verified'
                            ? `Disahkan Super Admin (${savedContract?.verifiedBy || providerName})`
                            : `Tanda tangan resmi ${providerName}`}
                          {savedContract?.verifiedAt
                            ? ` • ${formatDateId(savedContract.verifiedAt)}`
                            : savedContract?.providerSignedAt
                            ? ` • ${formatDateId(savedContract.providerSignedAt)}`
                            : ''}
                        </div>
                      </>
                    ) : (
                      <div className="bg-white/70 border border-dashed border-slate-300 rounded-lg px-4 py-6 w-full text-center space-y-1">
                        <div className="font-extrabold tracking-wide text-[#0F2942]">
                          {providerName}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {verificationStatus === 'pending_verification'
                            ? 'Menunggu pengesahan & verifikasi Super Admin'
                            : 'Pengesahan resmi penyedia layanan'}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#E6EBF1] text-center text-[11px] font-semibold text-slate-700">
                    {savedContract?.providerSignedByName || providerName}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Matching PDF */}
            <div className="pt-4 border-t border-[#C9A24B]/80 text-center space-y-1">
              <div className="text-sm font-extrabold text-[#0F2942] tracking-wide">
                {providerName}
              </div>
              <div className="text-[11px] text-slate-500">
                Terima kasih telah mempercayakan kebutuhan digital {effectiveBusinessName} kepada kami.
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // SUB-MENU: LAYANAN AKTIF (Hanya menampilkan layanan berjalan beserta detail masa aktif)
  if (section === 'active') {
    const activeCycle: BillingCycle =
      subMeta?.billingCycle ||
      activeServiceDetails?.billingCycle ||
      (activePlanCode.includes('year') || activePlanCode.includes('tahun') ? 'yearly' : 'monthly');
    const activeCycleUnit = getCycleUnitLabel(activeCycle);
    const activeUnitPrice =
      subMeta?.price ?? activeServiceDetails?.defaultPrice ?? (activeCycle === 'yearly' ? 849000 : 89000);
    const activeDurationCount =
      subMeta?.durationCount ||
      (activeServiceDetails ? getMinDuration(activeServiceDetails) : activeCycle === 'yearly' ? 1 : 6);
    const targetEndIso = isTrialStatus
      ? subMeta?.trialEndsAt
      : subMeta?.expiresAt || currentTenant?.subscriptionExpiresAt;
    const remainingInfo = getRemainingDaysInfo(targetEndIso);
    const latestActiveOrder =
      tenantOrders.find((o) => o.id === subMeta?.activeOrderId) ||
      tenantOrders.find((o) => o.status === 'confirmed' || o.status === 'trial_active') ||
      null;
    const activeFeatures =
      activeServiceDetails?.features && activeServiceDetails.features.length > 0
        ? activeServiceDetails.features
        : [
            'Website bisnis profesional & katalog layanan lengkap',
            'Sistem booking online, Sales Order & Invoice otomatis',
            'Galeri portofolio, kalender jadwal & laporan keuangan',
            'Integrasi WhatsApp & domain/hosting standar selama masa aktif',
          ];

    return (
      <div className="max-w-6xl space-y-5">
        {/* Active Service Summary Header */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E6EBF1] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="w-4 h-4 text-[#1677FF]" />
              <span className="font-bold text-base text-slate-900">
                {currentTenant?.name || 'Tenant Aktif'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
                {subMeta?.serviceName || activeServiceDetails?.name || `Paket ${activePlanCode.toUpperCase()}`}
              </span>
              {currentTenant?.status === 'suspended' ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]">
                  Suspended
                </span>
              ) : isTrialStatus ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F9F0FF] text-[#722ED1] border border-[#D3ADF7]">
                  Sesi Trial ({trialDays} Hari)
                </span>
              ) : isTrialExpired ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]">
                  Trial Berakhir — Perlu Pelunasan
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]">
                  Layanan Aktif
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500">
              Ringkasan paket platform yang sedang aktif pada bisnis Anda beserta rincian masa berlaku, domain, dan fasilitas layanan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {trialOrderNeedingSettlement && canCheckout && (
              <button
                type="button"
                onClick={() => openPaymentStepForOrder(trialOrderNeedingSettlement)}
                className="h-9 px-4 bg-[#722ED1] hover:bg-[#531DAB] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Bayar Pelunasan</span>
              </button>
            )}
            {canCheckout && (
              <button
                type="button"
                onClick={() => onNavigateSection?.('packages')}
                className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Upgrade &amp; Paket</span>
              </button>
            )}
            <button
              type="button"
              onClick={loadSubscriptionData}
              disabled={isLoading}
              className="h-9 px-3 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {/* Trial / Renewal Alert */}
        {(isTrialStatus || isTrialExpired || remainingInfo.isSoon || remainingInfo.isExpired) && (
          <div
            className={`p-4 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isTrialExpired || remainingInfo.isExpired
                ? 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
                : isTrialStatus
                ? 'bg-[#F9F0FF] border-[#D3ADF7] text-[#531DAB]'
                : 'bg-[#FFFBE6] border-[#FFE58F] text-[#AD6800]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {isTrialExpired
                    ? 'Sesi Trial Langganan Telah Berakhir'
                    : isTrialStatus
                    ? `Tenant Berada pada Sesi Trial ${trialDays} Hari (DP Terkonfirmasi)`
                    : remainingInfo.isExpired
                    ? 'Masa Aktif Paket Langganan Telah Berakhir'
                    : `Masa Aktif Layanan Segera Berakhir (${remainingInfo.label})`}
                </div>
                <p className="text-[11px] opacity-90">
                  {isTrialStatus || isTrialExpired ? (
                    <>
                      Lakukan pelunasan sisa tagihan sebesar{' '}
                      <strong className="font-mono">
                        Rp {(subMeta?.remainingAmount || 0).toLocaleString('id-ID')}
                      </strong>{' '}
                      agar masa aktif paket penuh langsung berjalan.
                    </>
                  ) : (
                    'Segera lakukan perpanjangan melalui menu Upgrade & Paket agar website bisnis tetap aktif tanpa gangguan.'
                  )}
                </p>
              </div>
            </div>

            {trialOrderNeedingSettlement && canCheckout ? (
              <button
                type="button"
                onClick={() => openPaymentStepForOrder(trialOrderNeedingSettlement)}
                className="h-9 px-4 bg-[#722ED1] hover:bg-[#531DAB] text-white rounded-lg font-semibold shrink-0"
              >
                Lunasi Sekarang
              </button>
            ) : canCheckout ? (
              <button
                type="button"
                onClick={() => onNavigateSection?.('packages')}
                className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-semibold shrink-0"
              >
                Perpanjang Paket
              </button>
            ) : null}
          </div>
        )}

        {/* 4 Key Detail Cards of Currently Active Service */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
          <div className="bg-white p-4 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-1.5">
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>{isTrialStatus ? 'Batas Akhir Trial' : 'Masa Aktif Paket'}</span>
            </div>
            <div className="font-mono font-bold text-base text-slate-900">
              {isTrialStatus ? trialEndsLabel : expiresLabel}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                  remainingInfo.isExpired
                    ? 'bg-[#FFF1F0] text-[#CF1322]'
                    : remainingInfo.isSoon
                    ? 'bg-[#FFFBE6] text-[#AD6800]'
                    : 'bg-[#F6FFED] text-[#389E0D]'
                }`}
              >
                {remainingInfo.label}
              </span>
            </div>
            {!isTrialStatus && subscribedLabel !== '-' && (
              <div className="text-[11px] text-slate-500">
                Aktif sejak: <strong className="text-slate-700">{subscribedLabel}</strong>
              </div>
            )}
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-1.5">
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>Paket &amp; Siklus Berjalan</span>
            </div>
            <div className="font-bold text-base text-slate-900">
              {subMeta?.serviceName || activeServiceDetails?.name || `Paket ${activePlanCode.toUpperCase()}`}
            </div>
            <div className="font-mono text-slate-700 font-semibold">
              Rp {activeUnitPrice.toLocaleString('id-ID')}
              <span className="font-sans font-normal text-slate-500"> / {activeCycleUnit}</span>
            </div>
            <div className="text-[11px] text-slate-500">
              Durasi: <strong className="text-slate-700">{activeDurationCount} {activeCycleUnit}</strong> ({activeCycle === 'yearly' ? 'Tahunan' : 'Bulanan'})
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-1.5">
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>Status Pembayaran Paket</span>
            </div>
            <div className="font-mono font-bold text-base text-slate-900">
              Rp {(subMeta?.totalAmount ?? latestActiveOrder?.amount ?? activeUnitPrice * activeDurationCount).toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-slate-600">
              Terbayar:{' '}
              <strong className="font-mono text-[#389E0D]">
                Rp {(subMeta?.paidAmount ?? latestActiveOrder?.paidAmount ?? (isTrialStatus ? 0 : activeUnitPrice * activeDurationCount)).toLocaleString('id-ID')}
              </strong>
            </div>
            {(subMeta?.remainingAmount ?? 0) > 0 ? (
              <div className="text-[11px] text-[#CF1322] font-medium">
                Sisa Pelunasan:{' '}
                <strong className="font-mono">
                  Rp {(subMeta?.remainingAmount || 0).toLocaleString('id-ID')}
                </strong>
              </div>
            ) : (
              <div className="text-[11px] text-[#389E0D] font-medium">
                Status: Lunas (Tidak ada sisa tagihan)
              </div>
            )}
          </div>

          <div className="bg-white p-4 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-1.5">
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>Domain &amp; Identitas Sistem</span>
            </div>
            <div className="font-semibold text-sm text-slate-900 truncate" title={currentTenant?.primaryDomain || currentTenant?.slug}>
              {currentTenant?.primaryDomain || `${currentTenant?.slug || 'bisnis'}.aura-atelier.id`}
            </div>
            <div className="text-[11px] text-slate-500">
              Kode Tenant: <strong className="font-mono text-slate-700">{currentTenant?.slug || '-'}</strong>
            </div>
            {latestActiveOrder && (
              <div className="text-[11px] text-slate-500">
                Invoice Aktif: <strong className="font-mono text-[#1677FF]">{latestActiveOrder.invoiceCode}</strong>
              </div>
            )}
          </div>
        </div>

        {/* Active Package Facilities & Quick Links */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#F0F0F0]">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Fasilitas Layanan yang Sedang Aktif
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Fitur platform yang tercakup dalam paket {subMeta?.serviceName || activeServiceDetails?.name || 'langganan Anda'} saat ini.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => onNavigateSection?.('bills')}
                className="h-8 px-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1] hover:border-[#91CAFF] text-slate-700 font-medium inline-flex items-center gap-1.5"
              >
                <Receipt className="w-3.5 h-3.5 text-[#1677FF]" />
                <span>Tagihan ({unpaidOrders.length})</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection?.('contract')}
                className="h-8 px-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1] hover:border-[#91CAFF] text-slate-700 font-medium inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[#1677FF]" />
                <span>Kontrak Kerja Sama</span>
              </button>
            </div>
          </div>

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-700">
            {activeFeatures.map((feat, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{feat}</span>
              </li>
            ))}
          </ul>

          {canCheckout && (
            <div className="pt-3 border-t border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <span className="text-slate-600">
                Ingin memperpanjang masa aktif atau beralih ke paket tahunan yang lebih hemat?
              </span>
              <button
                type="button"
                onClick={() => onNavigateSection?.('packages')}
                className="h-9 px-4 bg-[#E6F4FF] hover:bg-[#BAE0FF] text-[#1677FF] border border-[#91CAFF] rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span>Buka Menu Upgrade &amp; Paket</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // SUB-MENU: UPGRADE & PAKET (Katalog Paket Platform + 4-Step Checkout Flow)
  return (
    <div className="max-w-6xl space-y-5">
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
              : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-[#CF1322] shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {renderStepHeader('catalog')}

      {/* Step 1 Header & Filter */}
      <div className="bg-white p-4 rounded-2xl border border-[#E6EBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Sparkles className="w-4 h-4 text-[#1677FF]" />
            <span>Pilih Paket Layanan Platform</span>
          </div>
          <p className="text-xs text-slate-500">
            Tersedia skema DP {dpPercentage}% dengan Trial {trialDays} Hari atau pembayaran lunas 100%.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'all', label: `Semua (${services.length})` },
              {
                id: 'monthly',
                label: `Bulanan (${services.filter((s) => getPlanPricingBreakdown(s).monthlyPrice > 0).length})`,
              },
              {
                id: 'yearly',
                label: `Tahunan (${services.filter((s) => getPlanPricingBreakdown(s).yearlyPrice > 0).length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCycleFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                cycleFilter === tab.id
                  ? 'bg-[#1677FF] text-white shadow-xs'
                  : 'bg-[#FAFAFA] text-slate-600 border border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Package Cards */}
      {filteredServices.length === 0 && !isLoading ? (
        <div className="bg-white p-8 rounded-2xl border border-[#E6EBF1] text-center text-xs text-slate-500">
          Belum ada paket layanan aktif untuk filter ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredServices.map((plan) => {
            const pricing = getPlanPricingBreakdown(plan);
            const selectedCardCycle: BillingCycle = pricing.hasDualPricing
              ? cardCycleChoice[plan.id] ||
                (cycleFilter === 'yearly'
                  ? 'yearly'
                  : cycleFilter === 'monthly'
                  ? 'monthly'
                  : 'yearly')
              : pricing.yearlyPrice > 0 && pricing.monthlyPrice === 0
              ? 'yearly'
              : 'monthly';
            const displayPrice =
              selectedCardCycle === 'yearly'
                ? pricing.yearlyPrice || plan.defaultPrice
                : pricing.monthlyPrice || plan.defaultPrice;
            const minDur =
              selectedCardCycle === 'yearly' ? pricing.yearlyMin : pricing.monthlyMin;
            const unit = getCycleUnitLabel(selectedCardCycle);
            const isCurrent =
              activeServiceId === plan.id ||
              (!activeServiceId && (plan.code || '').toLowerCase() === activePlanCode);

            return (
              <div
                key={plan.id}
                className={`bg-white rounded-2xl border p-5 flex flex-col justify-between transition-all shadow-xs ${
                  isCurrent
                    ? 'border-[#1677FF] ring-2 ring-[#1677FF]/15'
                    : plan.isPopular
                    ? 'border-[#91CAFF]'
                    : 'border-[#E6EBF1]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        selectedCardCycle === 'yearly'
                          ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                          : 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                      }`}
                    >
                      <Calendar className="w-3 h-3" />
                      <span>
                        {pricing.hasDualPricing
                          ? selectedCardCycle === 'yearly'
                            ? 'Tahunan (Lebih Hemat)'
                            : 'Skema Bulanan'
                          : selectedCardCycle === 'yearly'
                          ? 'Paket Tahunan'
                          : 'Paket Bulanan'}
                      </span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      {plan.isPopular && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          Rekomendasi
                        </span>
                      )}
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#1677FF] text-white">
                          <Check className="w-2.5 h-2.5" />
                          Aktif
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>

                    {/* Dual Billing Cycle Switcher inside Card */}
                    {pricing.hasDualPricing && (
                      <div className="mt-2.5 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F5F7FA] border border-[#E6EBF1] text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setCardCycleChoice((prev) => ({ ...prev, [plan.id]: 'monthly' }))
                          }
                          className={`py-1.5 px-2 rounded-lg font-semibold transition-all ${
                            selectedCardCycle === 'monthly'
                              ? 'bg-white text-[#1677FF] shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Bulanan
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCardCycleChoice((prev) => ({ ...prev, [plan.id]: 'yearly' }))
                          }
                          className={`py-1.5 px-2 rounded-lg font-semibold transition-all flex items-center justify-center gap-1 ${
                            selectedCardCycle === 'yearly'
                              ? 'bg-[#389E0D] text-white shadow-xs'
                              : 'text-[#389E0D] hover:bg-white/70'
                          }`}
                        >
                          <span>Tahunan</span>
                          {pricing.savingsPercent > 0 && (
                            <span
                              className={`text-[9.5px] px-1 py-0.2 rounded ${
                                selectedCardCycle === 'yearly'
                                  ? 'bg-white/20 text-white'
                                  : 'bg-[#F6FFED] text-[#389E0D]'
                              }`}
                            >
                              -{pricing.savingsPercent}%
                            </span>
                          )}
                        </button>
                      </div>
                    )}

                    <div className="mt-3 flex items-baseline gap-1">
                      <span className="text-2xl font-bold text-[#1677FF] font-mono tabular-nums">
                        Rp {displayPrice.toLocaleString('id-ID')}
                      </span>
                      <span className="text-xs text-slate-500">/ {unit}</span>
                    </div>

                    {pricing.hasDualPricing && pricing.savingsAmount > 0 ? (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] text-[11px] space-y-1">
                        <div className="flex justify-between gap-2 text-slate-600">
                          <span>Jika bulanan (12 bln):</span>
                          <span className="font-mono line-through text-slate-500">
                            Rp {pricing.annualizedMonthly.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 text-slate-800 font-medium">
                          <span>Jika per tahun sekaligus:</span>
                          <span className="font-mono font-bold text-[#237804]">
                            Rp {pricing.yearlyPrice.toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="pt-1 border-t border-[#D9F7BE] flex items-center justify-between gap-2 font-bold text-[#237804]">
                          <span>Jadi lebih hemat</span>
                          <span className="font-mono">
                            Rp {pricing.savingsAmount.toLocaleString('id-ID')} ({pricing.savingsPercent}%)
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1.5 inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-[#FAFAFA] border border-[#E6EBF1] text-slate-700">
                        Minimal pembelian: {minDur} {unit}
                      </div>
                    )}

                    {pricing.hasDualPricing && (
                      <div className="mt-1.5 text-[11px] text-slate-500">
                        Minimal pembelian: <strong>{minDur} {unit}</strong>
                        {selectedCardCycle === 'yearly' && (
                          <> &bull; Setara Rp {pricing.equivalentPerMonth.toLocaleString('id-ID')}/bln</>
                        )}
                      </div>
                    )}

                    {plan.description && (
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                        {plan.description}
                      </p>
                    )}
                  </div>

                  <div className="border-t border-[#F0F0F0] pt-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Fasilitas Layanan
                    </div>
                    <ul className="space-y-2 text-xs text-slate-700">
                      {(plan.features || []).map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#389E0D] shrink-0 mt-0.5" />
                          <span className="leading-snug">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-5 mt-5 border-t border-[#F0F0F0]">
                  {canCheckout && (
                    <button
                      type="button"
                      onClick={() => startCheckoutForPlan(plan, selectedCardCycle)}
                      className={`w-full h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        isCurrent
                          ? 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] hover:bg-[#BAE0FF]'
                          : 'bg-[#1677FF] text-white hover:bg-[#0958D9] shadow-xs'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>
                        {isCurrent
                          ? `Perpanjang (${selectedCardCycle === 'yearly' ? 'Tahunan' : 'Bulanan'})`
                          : `Pilih Paket ${selectedCardCycle === 'yearly' ? 'Tahunan' : 'Bulanan'}`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
