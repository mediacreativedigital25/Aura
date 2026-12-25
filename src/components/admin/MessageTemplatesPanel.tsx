import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Booking,
  IntegrationSettings,
  MUAProfile,
  MessageTemplateKey,
  MessageTemplatesMap,
  ReminderLog,
} from '../../types/mua';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  MESSAGE_TEMPLATE_DEFINITIONS,
  MessageTemplateCategory,
  SAMPLE_PREVIEW_BOOKING,
  TEMPLATE_VARIABLES,
  computeBookingOverdueDays,
  computeDaysUntilEvent,
  mergeMessageTemplates,
  renderMessageTemplate,
} from '../../lib/messageTemplates';
import {
  createDirectWhatsAppUrl,
  formatIndonesianDate,
  formatRupiah,
  sendFonnteMessage,
  testFonnteConnection,
} from '../../lib/fonnte';
import { getTenantTimezoneAbbr } from '../../lib/timezone';
import { buildAuthHeaders } from '../../lib/authSession';
import { useConfirm } from '../common/ConfirmDialog';
import {
  Check,
  Clock,
  MessageCircle,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Plug,
} from 'lucide-react';

interface MessageTemplatesPanelProps {
  settings: IntegrationSettings;
  profile: MUAProfile;
  bookings: Booking[];
  authToken: string | null;
  hasFonnteToken: boolean;
  autoSendConfirmation: boolean;
  autoSendReminderH3: boolean;
  autoSendReminderH1: boolean;
  onChangeAutoSendConfirmation: (val: boolean) => void;
  onChangeAutoSendReminderH3: (val: boolean) => void;
  onChangeAutoSendReminderH1: (val: boolean) => void;
  fonnteStatus: string;
  fonnteSaveNotice: string;
  fonnteBusy: boolean;
  onSaveFonnteAutomation: () => void;
  onTestFonnte: () => void;
  onUpdateSettings: (nextSettings: IntegrationSettings) => void;
  onAddReminderLog: (bookingId: string, log: ReminderLog) => void;
  onFonnteGatewayUpdated?: () => void | Promise<void>;
  isSuperAdmin?: boolean;
  providerFonnteTokenMasked?: string;
}

const CATEGORY_GROUPS: Array<{ id: MessageTemplateCategory; label: string }> = [
  { id: 'orders', label: 'Pesanan & Pembayaran' },
  { id: 'overdue', label: 'Pembayaran Terlambat' },
  { id: 'event', label: 'Pengingat Acara & Ulasan' },
];

function renderWhatsAppFormattedLine(line: string, lineIdx: number): React.ReactNode {
  // Parse *bold* and _italic_ safely using React nodes
  const tokens: React.ReactNode[] = [];
  const regex = /(\*[^*\n]+\*|_[^_\n]+_)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <strong key={`${lineIdx}-${partIdx++}`} className="font-semibold text-[#262626]">
          {raw.slice(1, -1)}
        </strong>
      );
    } else if (raw.startsWith('_') && raw.endsWith('_')) {
      tokens.push(
        <em key={`${lineIdx}-${partIdx++}`} className="italic text-[#595959]">
          {raw.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex));
  }

  return tokens.length > 0 ? tokens : '\u00A0';
}

interface DueDispatchItem {
  booking: Booking;
  templateKey: MessageTemplateKey;
  templateLabel: string;
  reason: string;
  alreadySent: boolean;
  overdueDays?: number;
}

export const MessageTemplatesPanel: React.FC<MessageTemplatesPanelProps> = ({
  settings,
  profile,
  bookings,
  authToken,
  hasFonnteToken,
  autoSendConfirmation,
  autoSendReminderH3,
  autoSendReminderH1,
  onChangeAutoSendConfirmation,
  onChangeAutoSendReminderH3,
  onChangeAutoSendReminderH1,
  fonnteStatus,
  fonnteSaveNotice,
  fonnteBusy,
  onSaveFonnteAutomation,
  onTestFonnte,
  onUpdateSettings,
  onAddReminderLog,
  onFonnteGatewayUpdated,
  isSuperAdmin = false,
  providerFonnteTokenMasked,
}) => {
  const confirm = useConfirm();
  const initialMap = useMemo(() => mergeMessageTemplates(settings), [settings]);
  const [draftTemplates, setDraftTemplates] = useState<MessageTemplatesMap>(initialMap);
  const [selectedKey, setSelectedKey] = useState<MessageTemplateKey>('order_created');
  const [subView, setSubView] = useState<'editor' | 'queue' | 'fonnte'>('editor');
  const [previewBookingId, setPreviewBookingId] = useState<string>(
    bookings[0]?.id || 'sample'
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [queueFeedback, setQueueFeedback] = useState<string>('');
  const [isBatchSending, setIsBatchSending] = useState(false);
  const [tenantFonnteInput, setTenantFonnteInput] = useState('');
  const [showTenantFonnteToken, setShowTenantFonnteToken] = useState(false);
  const [tenantTokenBusy, setTenantTokenBusy] = useState(false);
  const [tenantTokenFeedback, setTenantTokenFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraftTemplates((prev) => ({
      ...prev,
      order_created: {
        ...prev.order_created,
        enabled: initialMap.order_created.enabled,
      },
      reminder_h3: {
        ...prev.reminder_h3,
        enabled: initialMap.reminder_h3.enabled,
      },
      reminder_h1: {
        ...prev.reminder_h1,
        enabled: initialMap.reminder_h1.enabled,
      },
    }));
  }, [
    initialMap.order_created.enabled,
    initialMap.reminder_h3.enabled,
    initialMap.reminder_h1.enabled,
  ]);

  const activeDef = useMemo(
    () =>
      MESSAGE_TEMPLATE_DEFINITIONS.find((d) => d.key === selectedKey) ||
      MESSAGE_TEMPLATE_DEFINITIONS[0],
    [selectedKey]
  );

  const activeTemplate = draftTemplates[selectedKey] || DEFAULT_MESSAGE_TEMPLATES[selectedKey];

  const previewBooking = useMemo(() => {
    if (previewBookingId === 'sample') return SAMPLE_PREVIEW_BOOKING;
    return bookings.find((b) => b.id === previewBookingId) || SAMPLE_PREVIEW_BOOKING;
  }, [bookings, previewBookingId]);

  const simulatedOverdueDays =
    selectedKey === 'overdue_3'
      ? 3
      : selectedKey === 'overdue_7'
      ? 7
      : selectedKey === 'overdue_14'
      ? 14
      : selectedKey === 'overdue_30'
      ? 30
      : undefined;

  const renderedPreview = useMemo(
    () =>
      renderMessageTemplate(activeTemplate.content, previewBooking, profile, {
        overdueDays: simulatedOverdueDays,
      }),
    [activeTemplate.content, previewBooking, profile, simulatedOverdueDays]
  );

  const hasUnsavedChanges = useMemo(() => {
    for (const def of MESSAGE_TEMPLATE_DEFINITIONS) {
      const a = draftTemplates[def.key];
      const b = initialMap[def.key];
      if (!a || !b) return true;
      if (a.enabled !== b.enabled || a.content !== b.content) return true;
    }
    return false;
  }, [draftTemplates, initialMap]);

  const enabledCount = useMemo(
    () =>
      MESSAGE_TEMPLATE_DEFINITIONS.filter((d) => draftTemplates[d.key]?.enabled).length,
    [draftTemplates]
  );

  // Detect bookings eligible for scheduled reminders / overdue follow-ups today
  const dueQueueItems = useMemo<DueDispatchItem[]>(() => {
    const list: DueDispatchItem[] = [];
    for (const b of bookings) {
      if (b.status === 'cancelled') continue;
      const logs = b.reminderLogs || [];
      const hasLog = (key: MessageTemplateKey, legacy?: string) =>
        logs.some((l) => l.type === key || (legacy && l.type === legacy));

      const daysUntil = computeDaysUntilEvent(b.eventDate);
      const overdueDays = computeBookingOverdueDays(b);
      const remaining = Math.max(0, b.totalPrice - b.dpPaid);

      if (remaining > 0 && overdueDays >= 3) {
        let key: MessageTemplateKey = 'overdue_3';
        let label = 'Terlambat 3 Hari';
        if (overdueDays >= 30) {
          key = 'overdue_30';
          label = 'Terlambat 30 Hari';
        } else if (overdueDays >= 14) {
          key = 'overdue_14';
          label = 'Terlambat 14 Hari';
        } else if (overdueDays >= 7) {
          key = 'overdue_7';
          label = 'Terlambat 7 Hari';
        }
        list.push({
          booking: b,
          templateKey: key,
          templateLabel: label,
          reason: `Sisa ${formatRupiah(remaining)} · terlambat ${overdueDays} hari`,
          alreadySent: hasLog(key),
          overdueDays,
        });
      }

      if (daysUntil === 7) {
        list.push({
          booking: b,
          templateKey: 'reminder_h7',
          templateLabel: 'Pengingat H-7',
          reason: `Acara 7 hari lagi (${formatIndonesianDate(b.eventDate)})`,
          alreadySent: hasLog('reminder_h7') || Boolean(b.reminderStatus?.h7Sent),
        });
      } else if (daysUntil === 3) {
        list.push({
          booking: b,
          templateKey: 'reminder_h3',
          templateLabel: 'Pengingat H-3',
          reason: `Acara 3 hari lagi (${formatIndonesianDate(b.eventDate)})`,
          alreadySent: hasLog('reminder_h3', 'H-3') || Boolean(b.reminderStatus?.h3Sent),
        });
      } else if (daysUntil === 1) {
        list.push({
          booking: b,
          templateKey: 'reminder_h1',
          templateLabel: 'Pengingat H-1',
          reason: `Acara besok pukul ${b.eventTime} ${getTenantTimezoneAbbr(profile)}`,
          alreadySent: hasLog('reminder_h1', 'H-1') || Boolean(b.reminderStatus?.h1Sent),
        });
      } else if (daysUntil === 0) {
        list.push({
          booking: b,
          templateKey: 'reminder_h0',
          templateLabel: 'Pengingat Hari-H (H-0)',
          reason: `Hari-H hari ini pukul ${b.eventTime} ${getTenantTimezoneAbbr(profile)}`,
          alreadySent: hasLog('reminder_h0', 'H-0') || Boolean(b.reminderStatus?.h0Sent),
        });
      } else if (b.status === 'completed' || (daysUntil !== null && daysUntil < 0 && daysUntil >= -7)) {
        list.push({
          booking: b,
          templateKey: 'event_completed_review',
          templateLabel: 'Selesai & Minta Ulasan',
          reason: `Acara selesai (${formatIndonesianDate(b.eventDate)})`,
          alreadySent: hasLog('event_completed_review'),
        });
      }
    }
    return list;
  }, [bookings]);

  const pendingQueueCount = useMemo(
    () =>
      dueQueueItems.filter(
        (item) => !item.alreadySent && draftTemplates[item.templateKey]?.enabled
      ).length,
    [dueQueueItems, draftTemplates]
  );

  const handleToggleTemplate = (key: MessageTemplateKey, enabled: boolean) => {
    setDraftTemplates((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || DEFAULT_MESSAGE_TEMPLATES[key]),
        enabled,
      },
    }));
  };

  const handleContentChange = (content: string) => {
    setDraftTemplates((prev) => ({
      ...prev,
      [selectedKey]: {
        ...(prev[selectedKey] || DEFAULT_MESSAGE_TEMPLATES[selectedKey]),
        content,
      },
    }));
  };

  const handleInsertVariable = (token: string) => {
    const el = textareaRef.current;
    const current = activeTemplate.content || '';
    if (!el) {
      handleContentChange(`${current}${current.endsWith(' ') || !current ? '' : ' '}${token}`);
      return;
    }

    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? start;
    const nextContent = current.slice(0, start) + token + current.slice(end);
    handleContentChange(nextContent);

    requestAnimationFrame(() => {
      el.focus();
      const nextCursor = start + token.length;
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleResetSingle = async () => {
    const ok = await confirm({
      title: 'Reset Template Pesan?',
      description: `Isi pesan untuk template "${activeDef.label}" akan dikembalikan ke teks bawaan sistem.`,
      variant: 'warning',
      confirmLabel: 'Ya, Reset',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    setDraftTemplates((prev) => ({
      ...prev,
      [selectedKey]: {
        ...DEFAULT_MESSAGE_TEMPLATES[selectedKey],
        enabled: prev[selectedKey]?.enabled ?? DEFAULT_MESSAGE_TEMPLATES[selectedKey].enabled,
      },
    }));
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    setSaveFeedback(null);

    const nextSettings: IntegrationSettings = {
      ...settings,
      autoSendConfirmation: draftTemplates.order_created.enabled,
      autoSendReminderH3: draftTemplates.reminder_h3.enabled,
      autoSendReminderH1: draftTemplates.reminder_h1.enabled,
      reminderH3Template: draftTemplates.reminder_h3.content,
      reminderH1Template: draftTemplates.reminder_h1.content,
      reminderH0Template: draftTemplates.reminder_h0.content,
      messageTemplates: draftTemplates,
    };

    try {
      if (authToken) {
        const res = await fetch('/api/integrations/config', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({
            autoSendConfirmation: draftTemplates.order_created.enabled,
            autoSendReminderH3: draftTemplates.reminder_h3.enabled,
            autoSendReminderH1: draftTemplates.reminder_h1.enabled,
            messageTemplates: draftTemplates,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSaveFeedback({
            type: 'err',
            text: data?.error || 'Gagal menyimpan template pesan ke server.',
          });
          setIsSaving(false);
          return;
        }
      }

      onUpdateSettings(nextSettings);
      onChangeAutoSendConfirmation(draftTemplates.order_created.enabled);
      onChangeAutoSendReminderH3(draftTemplates.reminder_h3.enabled);
      onChangeAutoSendReminderH1(draftTemplates.reminder_h1.enabled);
      setSaveFeedback({
        type: 'ok',
        text: 'Seluruh template pesan & status aktif berhasil disimpan.',
      });
      setTimeout(() => setSaveFeedback(null), 4000);
    } catch {
      setSaveFeedback({
        type: 'err',
        text: 'Terjadi kesalahan koneksi saat menyimpan ke server.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDispatchQueueItem = async (item: DueDispatchItem, viaFonnte: boolean) => {
    const tpl = draftTemplates[item.templateKey] || DEFAULT_MESSAGE_TEMPLATES[item.templateKey];
    const message = renderMessageTemplate(tpl.content, item.booking, profile, {
      overdueDays: item.overdueDays,
    });
    const rowId = `${item.booking.id}-${item.templateKey}`;

    if (viaFonnte) {
      if (!authToken) {
        setQueueFeedback('Sesi login diperlukan untuk mengirim pesan WhatsApp otomatis.');
        return;
      }
      setDispatchingId(rowId);
      const res = await sendFonnteMessage(authToken, item.booking.clientPhone, message);
      setDispatchingId(null);
      if (res.status) {
        onAddReminderLog(item.booking.id, {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          type: item.templateKey,
          channel: 'fonnte_api',
          recipientPhone: item.booking.clientPhone,
          recipientName: item.booking.clientName,
          status: 'delivered',
          snippet: `${item.templateLabel} terkirim via WhatsApp otomatis`,
        });
        setQueueFeedback(`Pesan ${item.templateLabel} berhasil dikirim ke ${item.booking.clientName}.`);
      } else {
        setQueueFeedback(
          `Gagal kirim ke ${item.booking.clientName}: ${res.message || 'Periksa koneksi WhatsApp otomatis'}.`
        );
      }
    } else {
      const waUrl = createDirectWhatsAppUrl(item.booking.clientPhone, message);
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      onAddReminderLog(item.booking.id, {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        type: item.templateKey,
        channel: 'whatsapp_direct',
        recipientPhone: item.booking.clientPhone,
        recipientName: item.booking.clientName,
        status: 'opened_link',
        snippet: `Link WhatsApp ${item.templateLabel} dibuka manual`,
      });
    }
  };

  const handleSendAllPending = async () => {
    if (!authToken || !hasFonnteToken) return;
    const targets = dueQueueItems.filter(
      (item) => !item.alreadySent && draftTemplates[item.templateKey]?.enabled
    );
    if (targets.length === 0) return;

    setIsBatchSending(true);
    let sent = 0;
    let failed = 0;
    for (const item of targets) {
      const tpl = draftTemplates[item.templateKey] || DEFAULT_MESSAGE_TEMPLATES[item.templateKey];
      const msg = renderMessageTemplate(tpl.content, item.booking, profile, {
        overdueDays: item.overdueDays,
      });
      const res = await sendFonnteMessage(authToken, item.booking.clientPhone, msg);
      if (res.status) {
        sent += 1;
        onAddReminderLog(item.booking.id, {
          id: `log-${Date.now()}-${sent}`,
          timestamp: new Date().toISOString(),
          type: item.templateKey,
          channel: 'fonnte_api',
          recipientPhone: item.booking.clientPhone,
          recipientName: item.booking.clientName,
          status: 'delivered',
          snippet: `${item.templateLabel} terkirim otomatis serentak via WhatsApp`,
        });
      } else {
        failed += 1;
      }
    }
    setIsBatchSending(false);
    setQueueFeedback(
      `Pengiriman serentak selesai: ${sent} terkirim${failed > 0 ? `, ${failed} gagal` : ''}.`
    );
  };

  const handleSaveTenantFonnteToken = async (clearToken = false) => {
    if (!authToken) return;
    if (!clearToken && !tenantFonnteInput.trim()) {
      setTenantTokenFeedback({
        type: 'err',
        text: 'Masukkan token WhatsApp bisnis terlebih dahulu.',
      });
      return;
    }

    setTenantTokenBusy(true);
    setTenantTokenFeedback(null);
    try {
      const res = await fetch('/api/integrations/config', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify(
          clearToken
            ? { clearFonnteToken: true }
            : { fonnteToken: tenantFonnteInput.trim() }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTenantTokenFeedback({
          type: 'err',
          text: String(data?.error || 'Gagal menyimpan token WhatsApp bisnis.'),
        });
        return;
      }

      onUpdateSettings({
        ...settings,
        hasTenantFonnteToken: Boolean(data?.config?.hasTenantFonnteToken),
        tenantFonnteTokenMasked: data?.config?.tenantFonnteTokenMasked || '',
        hasProviderFonnteToken: Boolean(data?.config?.hasProviderFonnteToken),
        fonnteTokenSource: data?.config?.fonnteTokenSource || 'none',
      });
      setTenantFonnteInput('');
      await onFonnteGatewayUpdated?.();
      const testRes = await testFonnteConnection(authToken);
      setTenantTokenFeedback({
        type: testRes.status ? 'ok' : 'err',
        text: clearToken
          ? `Token khusus bisnis dihapus. ${testRes.message}`
          : testRes.status
          ? `Token tersimpan & ${testRes.message}`
          : `Token tersimpan, tetapi pengujian gagal: ${testRes.message}`,
      });
    } catch {
      setTenantTokenFeedback({
        type: 'err',
        text: 'Gagal terhubung saat menyimpan token WhatsApp bisnis.',
      });
    } finally {
      setTenantTokenBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Action & Status Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#595959]">
          <span className="tabular-nums font-medium">
            <strong className="text-[#262626]">{enabledCount}</strong> / {MESSAGE_TEMPLATE_DEFINITIONS.length} template aktif
          </span>
          <span className="text-[#D9D9D9]" aria-hidden="true">•</span>
          <span className={hasFonnteToken ? 'text-[#389E0D] font-semibold' : 'text-[#D48806] font-semibold'}>
            {hasFonnteToken ? 'WhatsApp Otomatis Siap' : 'Mode Kirim Manual WA'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex flex-wrap items-center p-1 bg-[#F5F5F5] rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setSubView('editor')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                subView === 'editor'
                  ? 'bg-white text-[#262626] shadow-2xs'
                  : 'text-slate-600 hover:text-[#1677FF]'
              }`}
            >
              Editor Template
            </button>
            <button
              type="button"
              onClick={() => setSubView('queue')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                subView === 'queue'
                  ? 'bg-white text-[#262626] shadow-2xs'
                  : 'text-slate-600 hover:text-[#1677FF]'
              }`}
            >
              <span>Antrean Siap Kirim</span>
              {pendingQueueCount > 0 && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#1677FF] text-white tabular-nums">
                  {pendingQueueCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubView('fonnte')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                subView === 'fonnte'
                  ? 'bg-white text-[#262626] shadow-2xs'
                  : 'text-slate-600 hover:text-[#1677FF]'
              }`}
            >
              <Plug className="w-3.5 h-3.5" />
              <span>Koneksi &amp; Otomasi WhatsApp</span>
            </button>
          </div>

          {subView === 'editor' && (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveAll}
              className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Save className="w-3.5 h-3.5 text-white" />
              <span>{isSaving ? 'Menyimpan...' : hasUnsavedChanges ? 'Simpan Perubahan *' : 'Simpan Template'}</span>
            </button>
          )}
        </div>
      </div>

      {saveFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            saveFeedback.type === 'ok'
              ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
              : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
          }`}
        >
          {saveFeedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#CF1322] shrink-0" />
          )}
          <span>{saveFeedback.text}</span>
        </div>
      )}

      {subView === 'editor' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT RAIL: Daftar 12 Template Terkelompok */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-[#E6EBF1] shadow-xs divide-y divide-[#F0F0F0] overflow-hidden">
            {CATEGORY_GROUPS.map((group) => {
              const items = MESSAGE_TEMPLATE_DEFINITIONS.filter((d) => d.category === group.id);
              return (
                <div key={group.id} className="p-3 space-y-1">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    {group.label}
                  </div>
                  {items.map((item) => {
                    const tpl = draftTemplates[item.key];
                    const isSelected = selectedKey === item.key;
                    const isEnabled = Boolean(tpl?.enabled);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setSelectedKey(item.key)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-[#1677FF] text-white'
                            : 'hover:bg-[#FAFAFA] text-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{item.label}</div>
                          <div
                            className={`text-[10px] truncate mt-0.5 ${
                              isSelected ? 'text-[#BFBFBF]' : 'text-[#8C8C8C]'
                            }`}
                          >
                            {item.shortLabel}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-medium shrink-0 whitespace-nowrap ${
                            isSelected
                              ? isEnabled
                                ? 'text-emerald-300'
                                : 'text-[#8C8C8C]'
                              : isEnabled
                              ? 'text-[#389E0D]'
                              : 'text-[#8C8C8C]'
                          }`}
                        >
                          {isEnabled ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {/* RIGHT WORKSPACE: Editor + Sisip Variabel + Live Preview */}
          <div className="lg:col-span-8 space-y-4">
            {/* Editor Panel */}
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[#F0F0F0]">
                <div>
                  <div className="text-[11px] text-slate-600 font-semibold">
                    {activeDef.categoryLabel}
                  </div>
                  <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626] mt-0.5">{activeDef.label}</h4>
                  <p className="text-xs text-slate-600 mt-0.5">{activeDef.triggerDescription}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={activeTemplate.enabled}
                    onClick={() => handleToggleTemplate(selectedKey, !activeTemplate.enabled)}
                    className="inline-flex items-center gap-2 text-xs font-medium text-[#595959] select-none cursor-pointer"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                        activeTemplate.enabled ? 'bg-emerald-600' : 'bg-[#D9D9D9]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ${
                          activeTemplate.enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                    <span className="whitespace-nowrap">
                      {activeTemplate.enabled ? 'Otomatis Aktif' : 'Nonaktif'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetSingle}
                    title="Kembalikan isi template bawaan"
                    className="h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] rounded-lg border border-[#E6EBF1] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Default</span>
                  </button>
                </div>
              </div>

              {/* Sisip Variabel Cepat */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#595959]">
                    Sisip Variabel Cepat (klik untuk menambahkan ke posisi kursor)
                  </span>
                  <span className="text-[10px] text-[#8C8C8C]">
                    Gunakan *teks* untuk tebal, _teks_ untuk miring
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATE_VARIABLES.map((v) => {
                    const isSuggested = activeDef.suggestedVariables.includes(v.token);
                    return (
                      <button
                        key={v.token}
                        type="button"
                        onClick={() => handleInsertVariable(v.token)}
                        title={`Sisipkan ${v.label} (contoh: ${v.example})`}
                        className={`px-2 py-1 rounded-md text-[11px] font-mono transition-colors inline-flex items-center gap-1 border whitespace-nowrap ${
                          isSuggested
                            ? 'bg-[#FFFBE6] border-[#FFE58F] text-[#AD6800] hover:bg-[#FFF1B8]'
                            : 'bg-[#FAFAFA] border-[#E6EBF1] text-[#595959] hover:bg-[#F5F5F5]'
                        }`}
                      >
                        <Plus className="w-2.5 h-2.5 opacity-70" />
                        <span>{v.token}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Message Textarea */}
              <div>
                <div className="flex items-center justify-between text-[11px] text-[#8C8C8C] mb-1.5">
                  <label htmlFor="message-template-editor" className="font-semibold text-[#595959]">
                    Isi Template Pesan WhatsApp
                  </label>
                  <span className="font-mono tabular-nums">
                    {activeTemplate.content.length} karakter
                  </span>
                </div>
                <textarea
                  id="message-template-editor"
                  ref={textareaRef}
                  rows={10}
                  value={activeTemplate.content}
                  onChange={(e) => handleContentChange(e.target.value)}
                  className="w-full p-3.5 text-xs font-mono leading-relaxed border border-[#E6EBF1] rounded-xl bg-[#FAFAFA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 focus:border-[#1677FF] text-[#262626]"
                  placeholder="Tulis pesan template dengan placeholder seperti {clientName}..."
                />
              </div>
            </div>

            {/* Live Preview Panel */}
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-slate-600" />
                  <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                    Preview Live Pesan WhatsApp
                  </h4>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-[#8C8C8C] whitespace-nowrap">
                    Data Simulasi:
                  </label>
                  <select
                    value={previewBookingId}
                    onChange={(e) => setPreviewBookingId(e.target.value)}
                    className="h-8 px-2.5 text-xs border border-[#E6EBF1] rounded-lg bg-white text-slate-800 max-w-[230px]"
                  >
                    <option value="sample">Contoh Data Simulasi (Nadia)</option>
                    {bookings.slice(0, 15).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.soCode || b.bookingCode} · {b.clientName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* WhatsApp-style clean preview container */}
              <div className="p-4 sm:p-5 rounded-xl bg-[#EFEAE2] border border-[#E6EBF1]">
                <div className="max-w-lg bg-white rounded-xl rounded-tl-xs p-4 shadow-2xs border border-[#E6EBF1] space-y-1 text-[13px] text-slate-800 leading-relaxed">
                  {renderedPreview.split('\n').map((line, i) => (
                    <div key={i} className="break-words">
                      {renderWhatsAppFormattedLine(line, i)}
                    </div>
                  ))}
                  <div className="pt-1.5 flex items-center justify-end gap-1 text-[10px] text-[#8C8C8C] font-mono tabular-nums">
                    <span>{profile.atelierName}</span>
                    <span>·</span>
                    <Check className="w-3 h-3 text-[#389E0D]" />
                  </div>
                </div>
              </div>

              {/* Quick 1-click test action on real selected booking */}
              {previewBooking.id !== 'sample-preview' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <span className="text-[#8C8C8C]">
                    Tujuan pratinjau: <strong className="text-slate-800">{previewBooking.clientName}</strong> (+{previewBooking.clientPhone})
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={createDirectWhatsAppUrl(previewBooking.clientPhone, renderedPreview)}
                      target="_blank"
                      rel="noreferrer"
                      className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Kirim WA 1-Klik</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : subView === 'queue' ? (
        /* SUB-VIEW 2: ANTREAN PENGINGAT & JATUH TEMPO HARI INI */
        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="p-4 border-b border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                Antrean Pengingat Acara &amp; Pembayaran Terlambat
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Daftar pesanan yang hari ini memenuhi jadwal H-7, H-3, H-1, Hari-H, selesai acara, atau keterlambatan pembayaran 3–30 hari.
              </p>
            </div>
            <button
              type="button"
              disabled={!hasFonnteToken || !authToken || isBatchSending || pendingQueueCount === 0}
              onClick={handleSendAllPending}
              className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-50 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
            >
              <Send className="w-3.5 h-3.5 text-white" />
              <span>
                {isBatchSending
                  ? 'Mengirim Pesan...'
                  : `Kirim Semua Otomatis (${pendingQueueCount})`}
              </span>
            </button>
          </div>

          {queueFeedback && (
            <div className="mx-5 mt-4 p-3 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg text-xs text-slate-800">
              {queueFeedback}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5">Pesanan &amp; Client</th>
                  <th className="p-3.5">Template Pemicu</th>
                  <th className="p-3.5">Keterangan Jadwal / Tagihan</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Kirim 1-Klik</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {dueQueueItems.map((item) => {
                  const rowId = `${item.booking.id}-${item.templateKey}`;
                  const isBusy = dispatchingId === rowId;
                  const isTplActive = Boolean(draftTemplates[item.templateKey]?.enabled);
                  return (
                    <tr key={rowId} className="hover:bg-[#FAFAFA] transition-colors">
                      <td className="p-3.5">
                        <div className="font-semibold text-[#262626]">
                          {item.booking.clientName}
                        </div>
                        <div className="text-[11px] font-mono text-[#8C8C8C] tabular-nums">
                          {item.booking.soCode || item.booking.bookingCode} · +{item.booking.clientPhone}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-medium text-[#262626]">{item.templateLabel}</div>
                        <div className="text-[11px] text-[#8C8C8C]">
                          {isTplActive ? 'Template aktif' : 'Template nonaktif'}
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-600 tabular-nums">{item.reason}</td>
                      <td className="p-3.5">
                        {item.alreadySent ? (
                          <span className="text-[#389E0D] font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Sudah Dikirim</span>
                          </span>
                        ) : (
                          <span className="text-[#D48806] font-medium inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Siap Dikirim</span>
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy || !hasFonnteToken}
                            onClick={() => handleDispatchQueueItem(item, true)}
                            title={
                              hasFonnteToken
                                ? 'Kirim otomatis ke WhatsApp klien'
                                : 'Layanan WhatsApp otomatis belum aktif'
                            }
                            className="h-8 px-2.5 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-45 text-white rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <Sparkles className="w-3 h-3 text-white" />
                            <span>{isBusy ? 'Mengirim...' : 'Otomatis'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDispatchQueueItem(item, false)}
                            className="h-8 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WA 1-Klik</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {dueQueueItems.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-[#8C8C8C]">
                      Tidak ada pesanan yang jatuh tempo terlambat (3–30 hari) maupun masuk jadwal H-7 / H-3 / H-1 / Hari-H hari ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* SUB-VIEW 3: KONEKSI & OTOMASI FONNTE */
        <div className="max-w-4xl bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0F0F0]">
            <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight">
              <MessageCircle className="w-4 h-4 text-[#389E0D]" />
              <span>Koneksi WhatsApp &amp; Otomasi Pesan</span>
            </div>
            <span
              className={`text-[11px] font-medium px-2.5 py-1 rounded-md border ${
                hasFonnteToken
                  ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                  : 'bg-[#FFFBE6] border-[#FFE58F] text-[#D48806]'
              }`}
            >
              {hasFonnteToken ? 'Otomasi WhatsApp Aktif' : 'Manual WhatsApp Langsung'}
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Fitur ini mengirim notifikasi pesanan, verifikasi pembayaran ke Owner, tagihan terlambat (3–30 hari), dan pengingat jadwal (H-7, H-3, H-1, Hari-H) secara otomatis dan aman tanpa menampilkan kunci akses kepada pengunjung.
          </p>

          {/* Per-Studio Token + Provider Fallback Panel */}
          {(() => {
            const effectiveSource =
              settings.fonnteTokenSource && settings.fonnteTokenSource !== 'none'
                ? settings.fonnteTokenSource
                : hasFonnteToken
                ? 'provider'
                : 'none';
            return (
              <div className="p-4 bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[#262626]">
                    <KeyRound className="w-4 h-4 text-[#1677FF]" />
                    <span>Token WhatsApp Bisnis &amp; Default Platform</span>
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                      effectiveSource === 'tenant'
                        ? 'bg-[#E6F4FF] border-[#91CAFF] text-[#1677FF]'
                        : effectiveSource === 'provider'
                        ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                        : 'bg-[#FFFBE6] border-[#FFE58F] text-[#D48806]'
                    }`}
                  >
                    {effectiveSource === 'tenant'
                      ? `Token Bisnis (${settings.tenantFonnteTokenMasked || '****'})`
                      : effectiveSource === 'provider'
                      ? 'Default Penyedia Platform'
                      : 'Belum Terhubung'}
                  </span>
                </div>

                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Setiap bisnis dapat memakai <strong className="text-slate-800">Token WhatsApp</strong> sendiri agar pesan dikirim dari nomor bisnis masing-masing (memprioritaskan token ini di atas default platform). Jika dikosongkan, sistem otomatis memakai layanan bawaan Platform (<code className="font-mono text-[10px]">FONNTE_API_TOKEN</code>). Klik <strong className="text-slate-800">Simpan Token Bisnis</strong> agar token baru langsung tersimpan dan diuji.
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showTenantFonnteToken ? 'text' : 'password'}
                      value={tenantFonnteInput}
                      onChange={(e) => setTenantFonnteInput(e.target.value)}
                      placeholder={
                        settings.hasTenantFonnteToken
                          ? `Token aktif: ${settings.tenantFonnteTokenMasked || '****'} (isi untuk mengganti)`
                          : 'Tempel Token WhatsApp bisnis Anda di sini (opsional)...'
                      }
                      className="w-full h-9 pl-3 pr-9 border border-[#E6EBF1] rounded-lg bg-white text-xs text-[#262626] font-mono focus:outline-none focus:border-[#1677FF]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTenantFonnteToken((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#262626]"
                      aria-label={showTenantFonnteToken ? 'Sembunyikan token' : 'Tampilkan token'}
                    >
                      {showTenantFonnteToken ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={tenantTokenBusy || !authToken || !tenantFonnteInput.trim()}
                    onClick={() => handleSaveTenantFonnteToken(false)}
                    className="h-9 px-3.5 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-50 text-white rounded-lg font-medium whitespace-nowrap transition-colors"
                  >
                    {tenantTokenBusy ? 'Menyimpan...' : 'Simpan Token Bisnis'}
                  </button>

                  {settings.hasTenantFonnteToken && (
                    <button
                      type="button"
                      disabled={tenantTokenBusy || !authToken}
                      onClick={() => handleSaveTenantFonnteToken(true)}
                      className="h-9 px-3 bg-white hover:bg-[#F5F5F5] disabled:opacity-50 text-slate-700 border border-[#D9D9D9] rounded-lg font-medium whitespace-nowrap transition-colors"
                    >
                      Gunakan Default Platform
                    </button>
                  )}
                </div>

                {tenantTokenFeedback && (
                  <p
                    className={`text-[11px] font-medium ${
                      tenantTokenFeedback.type === 'ok' ? 'text-[#389E0D]' : 'text-[#CF1322]'
                    }`}
                  >
                    {tenantTokenFeedback.text}
                  </p>
                )}

                <div className="text-[11px] text-[#8C8C8C] pt-1.5 border-t border-[#F0F0F0] space-y-1.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      Layanan Penyedia:{' '}
                      <strong className={hasFonnteToken || settings.hasProviderFonnteToken ? 'text-[#389E0D]' : 'text-[#D48806]'}>
                        {settings.hasProviderFonnteToken || hasFonnteToken ? 'Tersedia' : 'Belum Aktif'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Sumber Aktif Saat Ini:{' '}
                      <strong className="text-slate-700">
                        {effectiveSource === 'tenant'
                          ? 'Token Bisnis Sendiri'
                          : effectiveSource === 'provider'
                          ? 'Default Penyedia'
                          : 'Mode WA Manual'}
                      </strong>
                    </span>
                    {isSuperAdmin && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Secret Server (<code className="font-mono text-[10px]">FONNTE_API_TOKEN</code>):{' '}
                          <strong className={`font-mono ${providerFonnteTokenMasked ? 'text-[#1677FF]' : 'text-[#D48806]'}`}>
                            {providerFonnteTokenMasked || 'Belum terbaca'}
                          </strong>
                        </span>
                      </>
                    )}
                  </div>
                  {isSuperAdmin && effectiveSource === 'tenant' && providerFonnteTokenMasked && (
                    <p className="text-[11px] text-[#D48806]">
                      Catatan: Tenant ini sedang memakai <strong>Token Bisnis</strong> ({settings.tenantFonnteTokenMasked || '••••••'}), sehingga mengganti <code className="font-mono text-[10px]">FONNTE_API_TOKEN</code> di Cloudflare tidak mengubah pengirim notifikasi tenant ini sampai tombol <strong>Gunakan Default Platform</strong> diklik.
                    </p>
                  )}
                </div>
              </div>
            );
          })()}

          <div className="space-y-2.5 text-xs pt-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8C8C8C]">
              Pemicu Otomatisasi Utama
            </p>
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSendConfirmation}
                onChange={(e) => onChangeAutoSendConfirmation(e.target.checked)}
                className="rounded border-[#D9D9D9] text-[#1677FF] focus:ring-[#1677FF]/25"
              />
              <span className="text-[#595959] font-medium">
                Kirim konfirmasi otomatis saat booking / Sales Order (SO) baru masuk
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSendReminderH3}
                onChange={(e) => onChangeAutoSendReminderH3(e.target.checked)}
                className="rounded border-[#D9D9D9] text-[#1677FF] focus:ring-[#1677FF]/25"
              />
              <span className="text-[#595959] font-medium">
                Aktifkan template pengingat otomatis H-3 (Persiapan Kulit &amp; Jadwal)
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSendReminderH1}
                onChange={(e) => onChangeAutoSendReminderH1(e.target.checked)}
                className="rounded border-[#D9D9D9] text-[#1677FF] focus:ring-[#1677FF]/25"
              />
              <span className="text-[#595959] font-medium">
                Aktifkan template pengingat otomatis H-1 (Konfirmasi Jam Hadir)
              </span>
            </label>
          </div>

          <div className="pt-2 border-t border-[#F0F0F0] flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              disabled={fonnteBusy}
              onClick={onSaveFonnteAutomation}
              className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{fonnteBusy ? 'Menyimpan...' : 'Simpan Pengaturan WhatsApp'}</span>
            </button>
            <button
              type="button"
              disabled={fonnteBusy}
              onClick={onTestFonnte}
              className="px-4 py-2 bg-[#F5F5F5] hover:bg-[#E6EBF1] disabled:opacity-60 text-slate-800 rounded-lg font-medium transition-colors whitespace-nowrap"
            >
              Uji Koneksi Device
            </button>
            <button
              type="button"
              onClick={() => setSubView('editor')}
              className="px-4 py-2 bg-[#E6F4FF] hover:bg-[#BAE0FF] text-[#1677FF] border border-[#91CAFF] rounded-lg font-medium transition-colors whitespace-nowrap"
            >
              Kelola 12 Template Pesan &rarr;
            </button>
            {fonnteSaveNotice && (
              <span className="text-xs text-[#389E0D] font-medium">
                {fonnteSaveNotice}
              </span>
            )}
          </div>

          {fonnteStatus && (
            <p className="text-[11px] text-[#595959] font-medium p-2.5 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg">
              Status: {fonnteStatus}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
