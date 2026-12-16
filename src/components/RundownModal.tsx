import React, { useState, useEffect } from 'react';
import { Booking, RundownItem, MUAProfile } from '../types/mua';
import { formatIndonesianDate } from '../lib/fonnte';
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
        person: assignedAssistant || 'Asisten MUA Studio',
      },
      {
        id: `rd-${Date.now()}-5`,
        time: `${formatTime(startHour, startMin)} - ${formatTime(startHour, startMin + 15)}`,
        activity: 'Final Touch-up, Setting Spray Locking, & Fitting Busana Pengantin',
        person: 'Seluruh Tim Studio',
      },
    ];

    setRundownItems(items);
    setSaveNotice('Rundown standar studio berhasil dibuat! Klik "Simpan Perubahan" untuk menyimpan.');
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

  const handleDeleteItem = (id: string) => {
    setRundownItems(rundownItems.filter((i) => i.id !== id));
  };

  const handleSave = () => {
    onSaveRundown(booking.id, rundownItems, assignedAssistant);
    setSaveNotice('Rundown & asisten berhasil disimpan ke sistem pesanan.');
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
Asisten     : ${assignedAssistant || 'Tim Pendamping Studio'}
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

    window.open(`https://wa.me/${finalPhone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-stone-950/60 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="relative w-full max-w-2xl bg-white rounded-2xl border border-stone-200/90 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col print:border-none print:shadow-none print:rounded-none print:w-full">
        {/* Top Control Header */}
        <div className="p-4 sm:p-5 bg-stone-900 text-white flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-300" />
            <div>
              <h3 className="font-serif text-base font-semibold text-white leading-tight">
                Rundown Jam Rias Hari-H (Run of Show)
              </h3>
              <p className="text-[11px] text-stone-400">
                {booking.clientName} · #{booking.bookingCode} · {formatIndonesianDate(booking.eventDate)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-100 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
              title="Cetak rundown untuk WO & Tim"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>

            <button
              onClick={handleCopyText}
              className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-100 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
              title="Salin teks rundown untuk chat WhatsApp"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copied ? 'Tersalin!' : 'Salin'}</span>
            </button>

            <button
              onClick={handleSendWhatsApp}
              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
              title="Kirim rundown ke WhatsApp klien / WO"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kirim WA</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 transition-colors"
              aria-label="Tutup Rundown"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {saveNotice && (
            <p className="p-2.5 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200 text-xs">
              {saveNotice}
            </p>
          )}

          {/* Letterhead / Event Summary */}
          <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 pb-2">
              <div>
                <span className="text-[10px] tracking-wider uppercase font-semibold text-stone-500">
                  Acara &amp; Pengantin
                </span>
                <h4 className="font-serif text-lg font-bold text-stone-900">
                  {booking.clientName}
                </h4>
                <p className="text-stone-600">
                  {booking.serviceName} ({booking.guestCount} orang rias)
                </p>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-stone-700 font-semibold block">
                  {formatIndonesianDate(booking.eventDate)}
                </span>
                <span className="text-stone-500 block">
                  Mulai Rias: <strong>{booking.eventTime} WIB</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-stone-600">
              <p>Lokasi: <span className="text-stone-800 font-medium">{booking.eventLocation}</span></p>
              <p>Lead Artist: <span className="text-stone-800 font-medium">{profile.artistName}</span></p>
            </div>
          </div>

          {/* Asisten Penata Hairdo / Pendamping (Editable by Admin) */}
          {canEdit && (
            <div className="p-4 bg-white rounded-xl border border-stone-200 space-y-2">
              <label className="text-[11px] font-semibold text-stone-700 block">
                Penugasan Asisten MUA / Penata Hijab &amp; Hairdo
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Contoh: Rina Amalia (Hairdo Stylist) & Dita (Asisten Makeup)"
                  value={assignedAssistant}
                  onChange={(e) => setAssignedAssistant(e.target.value)}
                  className="flex-1 px-3 py-2 bg-stone-50 border border-stone-300 rounded-lg text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                />
              </div>
            </div>
          )}

          {/* Generator Banner if empty */}
          {canEdit && rundownItems.length === 0 && (
            <div className="p-5 bg-amber-50/70 border border-amber-200/80 rounded-xl text-center space-y-3">
              <div className="w-10 h-10 bg-amber-100 text-amber-800 rounded-full flex items-center justify-center mx-auto">
                <ListOrdered className="w-5 h-5" />
              </div>
              <div>
                <h5 className="font-semibold text-amber-950 text-sm">
                  Belum Ada Rundown Jadwal Rias
                </h5>
                <p className="text-amber-800 text-xs mt-1 max-w-md mx-auto">
                  Buat alur waktu otomatis yang dihitung 2 jam sebelum waktu acara ({booking.eventTime} WIB),
                  lengkap dengan skin prep, complexion, hijab/hairdo, dan touch-up keluarga.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateDefaultRundown}
                className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Generate Rundown Standar Studio</span>
              </button>
            </div>
          )}

          {/* TIMELINE LIST */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-semibold text-stone-500 tracking-wider">
                Alur Waktu Pelaksanaan ({rundownItems.length} Sesi)
              </span>

              {canEdit && rundownItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleGenerateDefaultRundown}
                  className="text-stone-500 hover:text-stone-900 text-[11px] underline"
                >
                  Reset / Buat Ulang Otomatis
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {rundownItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-3 bg-white rounded-xl border border-stone-200 flex items-start justify-between gap-3 shadow-2xs"
                >
                  <div className="flex items-start gap-3">
                    <span className="px-2.5 py-1 bg-stone-900 text-amber-200 font-mono text-xs font-bold rounded-md shrink-0">
                      {item.time}
                    </span>
                    <div>
                      <p className="font-semibold text-stone-900 text-xs leading-snug">
                        {item.activity}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        PIC: <span className="text-stone-700 font-medium">{item.person}</span>
                      </p>
                    </div>
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      className="p-1 text-stone-400 hover:text-rose-600 transition-colors"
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
              className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3"
            >
              <span className="text-[11px] font-semibold text-stone-700 block">
                Tambah Sesi / Jam Tambahan
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  placeholder="Jam (Misal: 07:30 - 08:00)"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="sm:col-span-3 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs"
                  required
                />
                <input
                  type="text"
                  placeholder="Aktivitas (Misal: Touch-up Ganti Gaun Resepsi)"
                  value={newActivity}
                  onChange={(e) => setNewActivity(e.target.value)}
                  className="sm:col-span-6 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs"
                  required
                />
                <input
                  type="text"
                  placeholder="PIC (Misal: Lead MUA)"
                  value={newPerson}
                  onChange={(e) => setNewPerson(e.target.value)}
                  className="sm:col-span-3 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-1.5 bg-stone-800 hover:bg-stone-900 text-white rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambahkan ke Rundown</span>
              </button>
            </form>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex items-center justify-between gap-3 shrink-0 print:hidden">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-lg text-xs font-medium transition-colors"
          >
            Tutup
          </button>

          {canEdit && (
            <button
              onClick={handleSave}
              className="px-5 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium transition-colors shadow-xs"
            >
              Simpan Perubahan Rundown
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
