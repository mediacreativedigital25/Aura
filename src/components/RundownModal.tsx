import React, { useState, useEffect } from 'react';
import { Booking, RundownItem, MUAProfile } from '../types/mua';
import { formatIndonesianDate } from '../lib/fonnte';
import { useConfirm, useToast } from './common/ConfirmDialog';
import {
  Clock,
  Calendar,
  User,
  Plus,
  Trash2,
  Printer,
  MessageCircle,
  Copy,
  X,
  Sparkles,
  CheckCircle2,
  ListOrdered,
  Wand2,
} from 'lucide-react';

interface RundownModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: Booking | null;
  profile: MUAProfile;
  canEdit?: boolean;
  onSaveRundown: (bookingId: string, rundown: RundownItem[], assistant?: string) => void;
}

export const RundownModal: React.FC<RundownModalProps> = ({
  isOpen,
  onClose,
  booking,
  profile,
  canEdit = true,
  onSaveRundown,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [rundownItems, setRundownItems] = useState<RundownItem[]>([]);
  const [assignedAssistant, setAssignedAssistant] = useState<string>('');
  const [newTime, setNewTime] = useState<string>('');
  const [newActivity, setNewActivity] = useState<string>('');
  const [newPerson, setNewPerson] = useState<string>('Lead MUA');
  const [copied, setCopied] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string>('');

  useEffect(() => {
    if (booking) {
      setRundownItems(booking.rundown || []);
      setAssignedAssistant(booking.assignedAssistant || '');
      setSaveNotice('');
    }
  }, [booking]);

  if (!isOpen || !booking) return null;

  // Auto-generate standard MUA breakdown based on booking event time
  const handleGenerateDefaultRundown = () => {
    const timeParts = booking.eventTime.split(':');
    let startHour = parseInt(timeParts[0], 10);
    const startMin = parseInt(timeParts[1] || '0', 10);
    if (isNaN(startHour)) startHour = 6;

    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    const formatTime = (h: number, m: number) => {
      let finalH = h;
      let finalM = m;
      while (finalM >= 60) {
        finalM -= 60;
        finalH += 1;
      }
      while (finalM < 0) {
        finalM += 60;
        finalH -= 1;
      }
      if (finalH < 0) finalH += 24;
      if (finalH >= 24) finalH -= 24;
      return `${pad(finalH)}:${pad(finalM)}`;
    };

    // Calculate slots: 2 hours prior to eventTime
    const items: RundownItem[] = [
      {
        id: `rd-${Date.now()}-1`,
        time: `${formatTime(startHour - 2, startMin)} - ${formatTime(startHour - 2, startMin + 30)}`,
        activity: 'Skin Preparation, Deep Hydration & Cleansing Primer',
        person: profile.artistName,
      },
      {
        id: `rd-${Date.now()}-2`,
        time: `${formatTime(startHour - 2, startMin + 30)} - ${formatTime(startHour - 1, startMin + 15)}`,
        activity: 'Complexion Velvet Skin & Eye Makeup Detailing Pengantin',
        person: profile.artistName,
      },
      {
        id: `rd-${Date.now()}-3`,
        time: `${formatTime(startHour - 1, startMin + 15)} - ${formatTime(startHour - 1, startMin + 45)}`,
        activity: 'Hijab Styling / Hairdo & Pemasangan Veil / Mahkota Pengantin',
        person: assignedAssistant || 'Hairdo & Hijab Stylist',
      },
      {
        id: `rd-${Date.now()}-4`,
        time: `${formatTime(startHour - 1, startMin + 45)} - ${formatTime(startHour, startMin)}`,
        activity: 'Rias Keluarga / Ibu Pengantin & Touch-Up Pendamping',
        person: assignedAssistant || 'Asisten / Koordinator Lapangan',
      },
      {
        id: `rd-${Date.now()}-5`,
        time: `${formatTime(startHour, startMin)} - ${formatTime(startHour, startMin + 15)}`,
        activity: 'Final Touch-up, Setting Spray Locking, & Fitting Busana Pengantin',
        person: 'Seluruh Tim Pelaksana',
      },
    ];

    setRundownItems(items);
    setSaveNotice('Rundown standar berhasil dibuat! Klik "Simpan Perubahan" untuk menyimpan.');
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTime || !newActivity) return;
    const newItem: RundownItem = {
      id: `rd-${Date.now()}`,
      time: newTime,
      activity: newActivity,
      person: newPerson || profile.artistName,
    };
    setRundownItems([...rundownItems, newItem]);
    setNewTime('');
    setNewActivity('');
  };

  const handleDeleteItem = async (id: string) => {
    const target = rundownItems.find((i) => i.id === id);
    const ok = await confirm({
      title: 'Hapus Sesi Rundown?',
      description: target
        ? `Sesi "${target.activity}" (${target.time}) akan dihapus dari jadwal rundown ini.`
        : 'Sesi rundown ini akan dihapus dari daftar.',
      variant: 'danger',
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    setRundownItems(rundownItems.filter((i) => i.id !== id));
    toast.success('Sesi rundown berhasil dihapus.');
  };

  const handleSave = async () => {
    const ok = await confirm({
      title: 'Simpan Rundown & Asisten?',
      description: `Perubahan jadwal rundown acara untuk ${booking.clientName} akan disimpan ke pesanan.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    onSaveRundown(booking.id, rundownItems, assignedAssistant);
    setSaveNotice('Rundown & asisten berhasil disimpan ke sistem pesanan.');
    toast.success('Rundown & asisten berhasil disimpan.');
    setTimeout(() => setSaveNotice(''), 3000);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyText = () => {
    const text = `*RUNDOWN RIAS HARI-H (RUN OF SHOW)*
*${profile.atelierName}*
----------------------------------------
Klien       : ${booking.clientName} (#${booking.bookingCode})
Layanan     : ${booking.serviceName}
Hari/Tgl    : ${formatIndonesianDate(booking.eventDate)}
Lokasi      : ${booking.eventLocation}
Lead MUA    : ${profile.artistName}
Asisten     : ${assignedAssistant || 'Tim Pendamping'}
----------------------------------------
*JADWAL WAKTU RIAS:*
${
  rundownItems.length > 0
    ? rundownItems
        .map(
          (it, idx) =>
            `${idx + 1}. [${it.time}] ${it.activity} (${it.person})`
        )
        .join('\n')
    : 'Belum ada jadwal breakdown'
}
----------------------------------------
Catatan: Mohon pengantin dan keluarga siap 15 menit sebelum waktu rias masing-masing. Terima kasih!`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleSendWhatsApp = () => {
    const cleanPhone = booking.clientPhone.replace(/[^0-9]/g, '');
    const finalPhone = cleanPhone.startsWith('0') ? `62${cleanPhone.slice(1)}` : cleanPhone;
    const text = `Halo Kak ${booking.clientName}, berikut kami lampirkan *Rundown Jam Rias Hari-H* untuk acara ${booking.serviceName} tanggal ${formatIndonesianDate(booking.eventDate)}:

${
  rundownItems
    .map((it, idx) => `• *${it.time}*: ${it.activity} _(${it.person})_`)
    .join('\n')
}

Mohon panduan ini dapat dikoordinasikan juga dengan tim Wedding Organizer (WO) atau keluarga ya kak. Terima kasih!`;

    window.open(
      `https://wa.me/${finalPhone}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="relative w-full max-w-2xl bg-white rounded-xl border border-[#E6EBF1] shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col print:max-h-none print:border-none print:shadow-none print:rounded-none print:w-full text-xs">
        {/* Top Control Header */}
        <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#E6F4FF] text-[#1677FF] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-sans text-base font-semibold tracking-tight text-[#262626] leading-snug truncate">
                Rundown Jam Rias Hari-H
              </h3>
              <p className="text-[11px] text-[#8C8C8C] truncate">
                {booking.clientName} · #{booking.bookingCode} · {formatIndonesianDate(booking.eventDate)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Cetak rundown untuk WO & Tim"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>

            <button
              type="button"
              onClick={handleCopyText}
              className="px-3 py-1.5 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Salin teks rundown untuk chat WhatsApp"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copied ? 'Tersalin!' : 'Salin'}</span>
            </button>

            <button
              type="button"
              onClick={handleSendWhatsApp}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Kirim rundown ke WhatsApp klien / WO"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kirim WA</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
              aria-label="Tutup Rundown"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 text-xs">
          {saveNotice && (
            <p className="p-3 bg-[#F6FFED] text-[#389E0D] rounded-lg border border-[#B7EB8F] text-xs font-medium">
              {saveNotice}
            </p>
          )}

          {/* Letterhead / Event Summary */}
          <div className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F0F0F0] pb-2.5">
              <div>
                <span className="text-[10px] tracking-wider uppercase font-semibold text-[#8C8C8C]">
                  Acara &amp; Pengantin
                </span>
                <h4 className="font-sans text-base font-semibold text-[#262626] mt-0.5">
                  {booking.clientName}
                </h4>
                <p className="text-[#595959]">
                  {booking.serviceName} ({booking.guestCount} orang rias)
                </p>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-[#262626] font-semibold block">
                  {formatIndonesianDate(booking.eventDate)}
                </span>
                <span className="text-[#8C8C8C] block">
                  Mulai Rias: <strong className="text-[#262626]">{booking.eventTime} WIB</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5 text-[11px] text-[#595959]">
              <p>Lokasi: <span className="text-[#262626] font-medium">{booking.eventLocation}</span></p>
              <p>Lead Artist: <span className="text-[#262626] font-medium">{profile.artistName}</span></p>
            </div>
          </div>

          {/* Asisten Penata Hairdo / Pendamping (Editable by Admin) */}
          {canEdit && (
            <div className="p-4 bg-white rounded-xl border border-[#E6EBF1] space-y-2">
              <label className="text-[11px] font-semibold text-[#595959] block">
                Penugasan Asisten MUA / Penata Hijab &amp; Hairdo
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Contoh: Rina Amalia (Hairdo Stylist) & Dita (Asisten Makeup)"
                  value={assignedAssistant}
                  onChange={(e) => setAssignedAssistant(e.target.value)}
                  className="flex-1 px-3 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg text-xs text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                />
              </div>
            </div>
          )}

          {/* Generator Banner if empty */}
          {canEdit && rundownItems.length === 0 && (
            <div className="p-5 bg-[#E6F4FF]/60 border border-[#91CAFF] rounded-xl text-center space-y-3">
              <div className="w-10 h-10 bg-[#E6F4FF] text-[#1677FF] rounded-lg flex items-center justify-center mx-auto border border-[#91CAFF]">
                <ListOrdered className="w-5 h-5" />
              </div>
              <div>
                <h5 className="font-semibold text-[#262626] text-sm">
                  Belum Ada Rundown Jadwal Rias
                </h5>
                <p className="text-[#595959] text-xs mt-1 max-w-md mx-auto">
                  Buat alur waktu otomatis yang dihitung 2 jam sebelum waktu acara ({booking.eventTime} WIB),
                  lengkap dengan skin prep, complexion, hijab/hairdo, dan touch-up keluarga.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateDefaultRundown}
                className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Generate Rundown Standar</span>
              </button>
            </div>
          )}

          {/* TIMELINE LIST */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-semibold text-[#8C8C8C] tracking-wider">
                Alur Waktu Pelaksanaan ({rundownItems.length} Sesi)
              </span>

              {canEdit && rundownItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleGenerateDefaultRundown}
                  className="text-[#1677FF] hover:text-[#0958D9] text-[11px] font-medium hover:underline"
                >
                  Reset / Buat Ulang Otomatis
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {rundownItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3 bg-white rounded-xl border border-[#E6EBF1] flex items-start justify-between gap-3 shadow-2xs"
                >
                  <div className="flex items-start gap-3">
                    <span className="px-2.5 py-1 bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] font-mono text-xs font-semibold rounded-md shrink-0 tabular-nums">
                      {item.time}
                    </span>
                    <div>
                      <p className="font-semibold text-[#262626] text-xs leading-snug">
                        {item.activity}
                      </p>
                      <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                        PIC: <span className="text-[#595959] font-medium">{item.person}</span>
                      </p>
                    </div>
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      className="p-1.5 rounded-lg text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] transition-colors"
                      title="Hapus sesi ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Add Item Form (Admin only) */}
          {canEdit && (
            <form
              onSubmit={handleAddItem}
              className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-3"
            >
              <span className="text-[11px] font-semibold text-[#262626] block">
                Tambah Sesi / Jam Tambahan
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  placeholder="Jam (07:30 - 08:00)"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="sm:col-span-3 px-3 py-2 bg-white border border-[#E6EBF1] rounded-lg text-xs text-[#262626] focus:outline-none focus:border-[#1677FF]"
                  required
                />
                <input
                  type="text"
                  placeholder="Aktivitas (Misal: Touch-up Ganti Gaun)"
                  value={newActivity}
                  onChange={(e) => setNewActivity(e.target.value)}
                  className="sm:col-span-6 px-3 py-2 bg-white border border-[#E6EBF1] rounded-lg text-xs text-[#262626] focus:outline-none focus:border-[#1677FF]"
                  required
                />
                <input
                  type="text"
                  placeholder="PIC (Lead MUA)"
                  value={newPerson}
                  onChange={(e) => setNewPerson(e.target.value)}
                  className="sm:col-span-3 px-3 py-2 bg-white border border-[#E6EBF1] rounded-lg text-xs text-[#262626] focus:outline-none focus:border-[#1677FF]"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 bg-[#E6F4FF] hover:bg-[#BAE0FF] text-[#1677FF] border border-[#91CAFF] rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambahkan ke Rundown</span>
              </button>
            </form>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0] flex items-center justify-end gap-2 shrink-0 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg text-xs font-medium transition-colors"
          >
            Tutup
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium transition-colors shadow-xs"
            >
              Simpan Perubahan Rundown
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
