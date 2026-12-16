import React, { useMemo, useRef, useState } from 'react';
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
import { createDirectWhatsAppUrl, formatIndonesianDate, formatRupiah, sendFonnteMessage } from '../../lib/fonnte';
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
  Plus,
} from 'lucide-react';

interface MessageTemplatesPanelProps {
  settings: IntegrationSettings;
  profile: MUAProfile;
  bookings: Booking[];
  authToken: string | null;
  hasFonnteToken: boolean;
  onUpdateSettings: (nextSettings: IntegrationSettings) => void;
  onAddReminderLog: (bookingId: string, log: ReminderLog) => void;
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
        <strong key={`${lineIdx}-${partIdx++}`} className="font-semibold text-stone-950">
          {raw.slice(1, -1)}
        </strong>
      );
    } else if (raw.startsWith('_') && raw.endsWith('_')) {
      tokens.push(
        <em key={`${lineIdx}-${partIdx++}`} className="italic text-stone-700">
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
  onUpdateSettings,
  onAddReminderLog,
}) => {
  const initialMap = useMemo(() => mergeMessageTemplates(settings), [settings]);
  const [draftTemplates, setDraftTemplates] = useState<MessageTemplatesMap>(initialMap);
  const [selectedKey, setSelectedKey] = useState<MessageTemplateKey>('order_created');
  const [subView, setSubView] = useState<'editor' | 'queue'>('editor');
  const [previewBookingId, setPreviewBookingId] = useState<string>(
    bookings[0]?.id || 'sample'
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [queueFeedback, setQueueFeedback] = useState<string>('');
  const [isBatchSending, setIsBatchSending] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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
          reason: `Acara besok pukul ${b.eventTime} WIB`,
          alreadySent: hasLog('reminder_h1', 'H-1') || Boolean(b.reminderStatus?.h1Sent),
        });
      } else if (daysUntil === 0) {
        list.push({
          booking: b,
          templateKey: 'reminder_h0',
          templateLabel: 'Pengingat Hari-H (H-0)',
          reason: `Hari-H hari ini pukul ${b.eventTime} WIB`,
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

  const handleResetSingle = () => {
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
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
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
        setQueueFeedback('Sesi login staff diperlukan untuk mengirim via Fonnte Gateway.');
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
          snippet: `${item.templateLabel} terkirim via Fonnte`,
        });
        setQueueFeedback(`Pesan ${item.templateLabel} berhasil dikirim ke ${item.booking.clientName}.`);
      } else {
        setQueueFeedback(
          `Gagal kirim ke ${item.booking.clientName}: ${res.message || 'Cek koneksi Fonnte'}.`
        );
      }
    } else {
      const waUrl = createDirectWhatsAppUrl(item.booking.clientPhone, message);
      window.open(waUrl, '_blank');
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
          snippet: `${item.templateLabel} terkirim otomatis batch via Fonnte`,
        });
      } else {
        failed += 1;
      }
    }
    setIsBatchSending(false);
    setQueueFeedback(
      `Pengiriman batch selesai: ${sent} terkirim${failed > 0 ? `, ${failed} gagal` : ''}.`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-stone-600">
            <span className="font-semibold text-stone-700">Otomasi WhatsApp Fonnte</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{enabledCount} dari {MESSAGE_TEMPLATE_DEFINITIONS.length} template aktif</span>
            <span aria-hidden="true">·</span>
            <span className={hasFonnteToken ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
              {hasFonnteToken ? 'Fonnte Gateway Siap' : 'Mode Kirim Manual WA'}
            </span>
          </div>
          <h3 className="font-serif text-xl font-normal text-stone-950 mt-1">
            Pengaturan Template Pesan Otomatis
          </h3>
          <p className="text-xs text-stone-600 mt-0.5">
            Atur isi pesan untuk pesanan baru, konfirmasi, pembayaran, tagihan terlambat (3–30 hari), pengingat acara (H-7 s.d. H-0), hingga permintaan ulasan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 bg-stone-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setSubView('editor')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                subView === 'editor'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Editor Template
            </button>
            <button
              type="button"
              onClick={() => setSubView('queue')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                subView === 'queue'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <span>Antrean Siap Kirim</span>
              {pendingQueueCount > 0 && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-stone-900 text-white tabular-nums">
                  {pendingQueueCount}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveAll}
            className="h-9 px-4 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Save className="w-3.5 h-3.5 text-amber-200" />
            <span>{isSaving ? 'Menyimpan...' : hasUnsavedChanges ? 'Simpan Perubahan *' : 'Simpan Template'}</span>
          </button>
        </div>
      </div>

      {saveFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            saveFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {saveFeedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{saveFeedback.text}</span>
        </div>
      )}

      {subView === 'editor' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT RAIL: Daftar 12 Template Terkelompok */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-stone-200 shadow-xs divide-y divide-stone-100 overflow-hidden">
            {CATEGORY_GROUPS.map((group) => {
              const items = MESSAGE_TEMPLATE_DEFINITIONS.filter((d) => d.category === group.id);
              return (
                <div key={group.id} className="p-3 space-y-1">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-600">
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
                            ? 'bg-stone-900 text-white'
                            : 'hover:bg-stone-50 text-stone-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{item.label}</div>
                          <div
                            className={`text-[10px] truncate mt-0.5 ${
                              isSelected ? 'text-stone-300' : 'text-stone-500'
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
                                : 'text-stone-400'
                              : isEnabled
                              ? 'text-emerald-700'
                              : 'text-stone-400'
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
          <div className="lg:col-span-8 space-y-5">
            {/* Editor Panel */}
            <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-stone-100">
                <div>
                  <div className="text-[11px] text-stone-600 font-semibold">
                    {activeDef.categoryLabel}
                  </div>
                  <h4 className="font-serif text-lg font-normal text-stone-950 mt-0.5">{activeDef.label}</h4>
                  <p className="text-xs text-stone-600 mt-0.5">{activeDef.triggerDescription}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={activeTemplate.enabled}
                    onClick={() => handleToggleTemplate(selectedKey, !activeTemplate.enabled)}
                    className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 select-none cursor-pointer"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                        activeTemplate.enabled ? 'bg-emerald-600' : 'bg-stone-300'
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
                    className="h-8 px-2.5 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg border border-stone-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Default</span>
                  </button>
                </div>
              </div>

              {/* Sisip Variabel Cepat */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-stone-700">
                    Sisip Variabel Cepat (klik untuk menambahkan ke posisi kursor)
                  </span>
                  <span className="text-[10px] text-stone-400">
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
                            ? 'bg-amber-50/80 border-amber-200 text-amber-950 hover:bg-amber-100'
                            : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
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
                <div className="flex items-center justify-between text-[11px] text-stone-500 mb-1.5">
                  <label htmlFor="message-template-editor" className="font-semibold text-stone-700">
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
                  className="w-full p-3.5 text-xs font-mono leading-relaxed border border-stone-200 rounded-xl bg-stone-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-900/15 text-stone-900"
                  placeholder="Tulis pesan template dengan placeholder seperti {clientName}..."
                />
              </div>
            </div>

            {/* Live Preview Panel */}
            <div className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-stone-600" />
                  <h4 className="font-serif text-base font-semibold text-stone-950">
                    Preview Live Pesan WhatsApp
                  </h4>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-stone-500 whitespace-nowrap">
                    Data Simulasi:
                  </label>
                  <select
                    value={previewBookingId}
                    onChange={(e) => setPreviewBookingId(e.target.value)}
                    className="h-8 px-2.5 text-xs border border-stone-200 rounded-lg bg-white text-stone-800 max-w-[230px]"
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
              <div className="p-4 sm:p-5 rounded-xl bg-[#EFEAE2] border border-stone-200/80">
                <div className="max-w-lg bg-white rounded-xl rounded-tl-xs p-4 shadow-2xs border border-stone-200/60 space-y-1 text-[13px] text-stone-800 leading-relaxed">
                  {renderedPreview.split('\n').map((line, i) => (
                    <div key={i} className="break-words">
                      {renderWhatsAppFormattedLine(line, i)}
                    </div>
                  ))}
                  <div className="pt-1.5 flex items-center justify-end gap-1 text-[10px] text-stone-400 font-mono tabular-nums">
                    <span>{profile.atelierName}</span>
                    <span>·</span>
                    <Check className="w-3 h-3 text-emerald-600" />
                  </div>
                </div>
              </div>

              {/* Quick 1-click test action on real selected booking */}
              {previewBooking.id !== 'sample-preview' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <span className="text-stone-500">
                    Tujuan pratinjau: <strong className="text-stone-800">{previewBooking.clientName}</strong> (+{previewBooking.clientPhone})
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
      ) : (
        /* SUB-VIEW 2: ANTREAN PENGINGAT & JATUH TEMPO HARI INI */
        <div className="bg-white rounded-xl border border-stone-200 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-serif text-lg font-normal text-stone-950">
                Antrean Pengingat Acara &amp; Pembayaran Terlambat
              </h4>
              <p className="text-xs text-stone-600 mt-0.5">
                Daftar pesanan yang hari ini memenuhi jadwal H-7, H-3, H-1, Hari-H, selesai acara, atau keterlambatan pembayaran 3–30 hari.
              </p>
            </div>
            <button
              type="button"
              disabled={!hasFonnteToken || !authToken || isBatchSending || pendingQueueCount === 0}
              onClick={handleSendAllPending}
              className="h-9 px-4 bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
            >
              <Send className="w-3.5 h-3.5 text-amber-200" />
              <span>
                {isBatchSending
                  ? 'Mengirim Batch...'
                  : `Kirim Semua via Fonnte (${pendingQueueCount})`}
              </span>
            </button>
          </div>

          {queueFeedback && (
            <div className="mx-5 mt-4 p-3 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-800">
              {queueFeedback}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-stone-800">
              <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5">Pesanan &amp; Client</th>
                  <th className="p-3.5">Template Pemicu</th>
                  <th className="p-3.5">Keterangan Jadwal / Tagihan</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Kirim 1-Klik</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {dueQueueItems.map((item) => {
                  const rowId = `${item.booking.id}-${item.templateKey}`;
                  const isBusy = dispatchingId === rowId;
                  const isTplActive = Boolean(draftTemplates[item.templateKey]?.enabled);
                  return (
                    <tr key={rowId} className="hover:bg-stone-50/70 transition-colors">
                      <td className="p-3.5">
                        <div className="font-semibold text-stone-900">
                          {item.booking.clientName}
                        </div>
                        <div className="text-[11px] font-mono text-stone-500 tabular-nums">
                          {item.booking.soCode || item.booking.bookingCode} · +{item.booking.clientPhone}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-medium text-stone-900">{item.templateLabel}</div>
                        <div className="text-[11px] text-stone-500">
                          {isTplActive ? 'Template aktif' : 'Template nonaktif'}
                        </div>
                      </td>
                      <td className="p-3.5 text-stone-600 tabular-nums">{item.reason}</td>
                      <td className="p-3.5">
                        {item.alreadySent ? (
                          <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Sudah Dikirim</span>
                          </span>
                        ) : (
                          <span className="text-amber-700 font-medium inline-flex items-center gap-1">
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
                                ? 'Kirim otomatis via Fonnte Gateway'
                                : 'Token Fonnte belum aktif di Secrets server'
                            }
                            className="h-8 px-2.5 bg-stone-900 hover:bg-stone-800 disabled:opacity-45 text-white rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <Sparkles className="w-3 h-3 text-amber-200" />
                            <span>{isBusy ? 'Mengirim...' : 'Fonnte'}</span>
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
                    <td colSpan={5} className="p-8 text-center text-stone-500">
                      Tidak ada pesanan yang jatuh tempo terlambat (3–30 hari) maupun masuk jadwal H-7 / H-3 / H-1 / Hari-H hari ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
