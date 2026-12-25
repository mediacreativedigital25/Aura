import React, { useState } from 'react';
import { Booking, MUAProfile } from '../types/mua';
import { formatRupiah, formatIndonesianDate } from '../lib/fonnte';
import { getTenantTimezoneAbbr } from '../lib/timezone';
import { getBookingCategoryLabel, resolveBookingCategory } from '../lib/bookingCategories';
import { uploadMediaAsset } from '../lib/imageUpload';
import {
  Search,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  AlertCircle,
  FileText,
  Upload,
  MessageCircle,
  X,
  Sparkles,
  ArrowRight,
  User,
  ShieldCheck,
  Check,
} from 'lucide-react';

interface OrderTrackerModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookings: Booking[];
  profile: MUAProfile;
  onUpdateBooking: (booking: Booking) => void;
  onOpenInvoice: (booking: Booking) => void;
  initialBookingCode?: string;
}

export const OrderTrackerModal: React.FC<OrderTrackerModalProps> = ({
  isOpen,
  onClose,
  bookings,
  profile,
  onUpdateBooking,
  onOpenInvoice,
  initialBookingCode = '',
}) => {
  const [searchCode, setSearchCode] = useState<string>(initialBookingCode);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(() => {
    if (initialBookingCode) {
      return (
        bookings.find(
          (b) =>
            b.bookingCode.trim().toLowerCase() ===
            initialBookingCode.trim().toLowerCase()
        ) || null
      );
    }
    return null;
  });
  const [hasSearched, setHasSearched] = useState<boolean>(Boolean(initialBookingCode));
  const [isUploadingReceipt, setIsUploadingReceipt] = useState<boolean>(false);
  const [uploadNotice, setUploadNotice] = useState<string>('');

  if (!isOpen) return null;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setHasSearched(true);
    setUploadNotice('');
    const clean = searchCode.trim().toLowerCase();
    const found = bookings.find(
      (b) =>
        b.bookingCode.toLowerCase() === clean ||
        b.bookingCode.toLowerCase().replace(/[^a-z0-9]/g, '') ===
          clean.replace(/[^a-z0-9]/g, '')
    );
    setSelectedBooking(found || null);
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedBooking) return;

    setIsUploadingReceipt(true);
    setUploadNotice('');
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'receipts',
        maxWidth: 1200,
        quality: 0.85,
      });
      const updated: Booking = {
        ...selectedBooking,
        paymentReceiptUrl: uploaded.url,
        paymentReceiptDate: new Date().toISOString(),
        paymentStatus: selectedBooking.paymentStatus || 'dp_paid',
      };
      onUpdateBooking(updated);
      setSelectedBooking(updated);
      setUploadNotice('Bukti transfer berhasil diunggah dan disimpan!');
    } catch {
      setUploadNotice('Gagal mengunggah gambar. Gunakan file gambar yang valid (JPG atau PNG).');
    } finally {
      setIsUploadingReceipt(false);
      e.target.value = '';
    }
  };

  // Calculate days remaining to event
  const getDaysRemaining = (eventDateStr: string): number => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const target = new Date(eventDateStr);
    target.setHours(0, 0, 0, 0);
    const diffMs = target.getTime() - now.getTime();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  };

  const daysRemaining = selectedBooking ? getDaysRemaining(selectedBooking.eventDate) : 0;
  const isFullyPaid = selectedBooking
    ? selectedBooking.paymentStatus === 'paid_in_full' ||
      selectedBooking.dpPaid >= selectedBooking.totalPrice
    : false;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-stone-950/60 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white rounded-2xl border border-stone-200/90 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-stone-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="font-serif text-lg font-semibold tracking-tight text-white">
              Lacak Pesanan &amp; Rundown Rias
            </h3>
            <p className="text-xs text-stone-400 mt-0.5">
              Pantau status verifikasi, kwitansi resmi, dan jadwal hari-H
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 transition-colors"
            aria-label="Tutup Pelacakan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Input Box */}
        <div className="p-4 sm:p-6 bg-stone-50 border-b border-stone-200 shrink-0">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Masukkan Kode Booking (Contoh: MUA-2026-1102)"
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-1 focus:ring-stone-900 text-stone-900 uppercase font-mono tracking-wider"
                required
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
            >
              Cari Pesanan
            </button>
          </form>
        </div>

        {/* Content Area */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {/* Empty / Not Found State */}
          {hasSearched && !selectedBooking && (
            <div className="text-center py-10 space-y-3">
              <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h4 className="font-semibold text-stone-900 text-sm">
                Pesanan Tidak Ditemukan
              </h4>
              <p className="text-stone-500 max-w-sm mx-auto leading-relaxed">
                Kode booking &ldquo;{searchCode}&rdquo; belum terdaftar di sistem kami.
                Periksa kembali kode pesanan yang tercantum di konfirmasi WhatsApp Anda.
              </p>
            </div>
          )}

          {/* Not Searched Yet State */}
          {!hasSearched && !selectedBooking && (
            <div className="text-center py-10 space-y-3">
              <div className="w-12 h-12 bg-stone-100 text-stone-600 rounded-full flex items-center justify-center mx-auto">
                <Search className="w-6 h-6" />
              </div>
              <h4 className="font-semibold text-stone-900 text-sm">
                Cari Riwayat Reservasi Anda
              </h4>
              <p className="text-stone-500 max-w-sm mx-auto leading-relaxed">
                Ketikkan kode booking yang Anda terima saat pendaftaran untuk melihat kwitansi,
                unggah bukti transfer, atau mengecek rundown waktu rias.
              </p>
            </div>
          )}

          {/* BOOKING DETAILS DISPLAY */}
          {selectedBooking && (
            <div className="space-y-6">
              {/* Event Countdown Card */}
              <div className="bg-stone-900 text-white rounded-xl p-5 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="text-[10px] tracking-widest uppercase font-mono text-stone-400 block mb-1">
                      KODE RESERVASI: {selectedBooking.bookingCode} ·{' '}
                      {getBookingCategoryLabel(resolveBookingCategory(selectedBooking)).toUpperCase()}
                    </span>
                    <h4 className="font-serif text-xl sm:text-2xl font-normal text-white">
                      {selectedBooking.clientName}
                      {selectedBooking.partnerName ? ` & ${selectedBooking.partnerName}` : ''}
                    </h4>
                    <p className="text-xs text-stone-300 mt-1">
                      {selectedBooking.serviceName}
                      {selectedBooking.decorEventType
                        ? ` · Dekorasi ${selectedBooking.decorEventType}${
                            selectedBooking.decorWidthMeters
                              ? ` (${selectedBooking.decorWidthMeters}m)`
                              : ''
                          }`
                        : ''}
                    </p>
                  </div>

                  <div className="sm:text-right">
                    {daysRemaining > 0 ? (
                      <div className="inline-block p-2.5 bg-stone-800 rounded-lg text-left sm:text-right">
                        <span className="text-2xl font-bold font-serif text-amber-200 block leading-none">
                          {daysRemaining} Hari
                        </span>
                        <span className="text-[10px] text-stone-300 block mt-1">
                          Menuju Hari-H Acara
                        </span>
                      </div>
                    ) : daysRemaining === 0 ? (
                      <div className="inline-block p-2.5 bg-emerald-950 text-emerald-200 rounded-lg text-left sm:text-right border border-emerald-800">
                        <span className="text-base font-bold block leading-none">
                          Hari Ini Adalah Hari-H!
                        </span>
                        <span className="text-[10px] text-emerald-300 block mt-1">
                          Tim MUA siap melayani
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-stone-400">Acara Telah Berlangsung</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Status Stepper */}
              <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5">
                <span className="text-[10px] uppercase font-semibold text-stone-400 tracking-wider block mb-3">
                  Perjalanan Status Reservasi
                </span>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                  <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200">
                    <span className="font-bold block">1. Reservasi Masuk</span>
                    <span className="text-[10px] text-emerald-700">Tercatat di Sistem</span>
                  </div>

                  <div
                    className={`p-2 rounded-lg border ${
                      selectedBooking.status === 'confirmed' || isFullyPaid
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        : 'bg-amber-50 text-amber-900 border-amber-200'
                    }`}
                  >
                    <span className="font-bold block">2. Verifikasi DP</span>
                    <span className="text-[10px]">
                      {selectedBooking.status === 'confirmed'
                        ? 'DP Terverifikasi'
                        : 'Menunggu Bukti Transfer'}
                    </span>
                  </div>

                  <div
                    className={`p-2 rounded-lg border ${
                      isFullyPaid
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        : 'bg-stone-50 text-stone-500 border-stone-200'
                    }`}
                  >
                    <span className="font-bold block">3. Pelunasan</span>
                    <span className="text-[10px]">
                      {isFullyPaid ? 'Lunas' : 'Paling lambat H-3'}
                    </span>
                  </div>

                  <div
                    className={`p-2 rounded-lg border ${
                      selectedBooking.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        : 'bg-stone-50 text-stone-500 border-stone-200'
                    }`}
                  >
                    <span className="font-bold block">4. Selesai</span>
                    <span className="text-[10px]">
                      {selectedBooking.status === 'completed' ? 'Selesai Dirias' : 'Hari-H Acara'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Event & Logistics Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
                  <span className="text-[10px] uppercase font-semibold text-stone-400 tracking-wider block">
                    Jadwal &amp; Lokasi Rias
                  </span>
                  <div className="flex items-center gap-2 text-stone-800">
                    <Calendar className="w-4 h-4 text-stone-500 shrink-0" />
                    <span>{formatIndonesianDate(selectedBooking.eventDate)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-stone-800">
                    <Clock className="w-4 h-4 text-stone-500 shrink-0" />
                    <span>
                      {selectedBooking.akadTime
                        ? `Akad: ${selectedBooking.akadTime} ${getTenantTimezoneAbbr(profile)} · `
                        : ''}
                      Mulai Tim: {selectedBooking.eventTime} {getTenantTimezoneAbbr(profile)}
                    </span>
                  </div>
                  <div className="flex items-start gap-2 text-stone-800">
                    <MapPin className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" />
                    <span className="leading-snug">{selectedBooking.eventLocation}</span>
                  </div>
                  {selectedBooking.assignedAssistant && (
                    <div className="flex items-center gap-2 pt-2 border-t border-stone-200 text-stone-700">
                      <User className="w-3.5 h-3.5 text-stone-500" />
                      <span>Tim Pendamping: {selectedBooking.assignedAssistant}</span>
                    </div>
                  )}
                </div>

                {/* Financial Summary */}
                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
                  <span className="text-[10px] uppercase font-semibold text-stone-400 tracking-wider block">
                    Ringkasan Finansial
                  </span>
                  <div className="flex justify-between text-stone-600">
                    <span>Total Layanan:</span>
                    <span className="font-semibold text-stone-900 tabular-nums">
                      {formatRupiah(selectedBooking.totalPrice)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-800">
                    <span>DP Terbayar:</span>
                    <span className="font-semibold tabular-nums">
                      {formatRupiah(selectedBooking.dpPaid)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-stone-200 font-bold text-stone-900">
                    <span>Sisa Pelunasan:</span>
                    <span className="tabular-nums">
                      {formatRupiah(Math.max(0, selectedBooking.totalPrice - selectedBooking.dpPaid))}
                    </span>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(selectedBooking)}
                      className="w-full py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Lihat &amp; Cetak Kwitansi Resmi</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Rundown Hari-H Section */}
              <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h5 className="font-semibold text-stone-900">Rundown Jam Rias Hari-H</h5>
                    <p className="text-[11px] text-stone-500">
                      Panduan alur tata rias agar acara pernikahan/acara berjalan tepat waktu
                    </p>
                  </div>
                </div>

                {selectedBooking.rundown && selectedBooking.rundown.length > 0 ? (
                  <div className="space-y-2">
                    {selectedBooking.rundown.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="flex items-center justify-between p-2.5 bg-stone-50 rounded-lg text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-bold text-stone-800 bg-white px-2 py-0.5 rounded border border-stone-200">
                            {item.time}
                          </span>
                          <span className="font-medium text-stone-900">{item.activity}</span>
                        </div>
                        <span className="text-stone-500 text-[11px]">{item.person}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 bg-stone-50 rounded-lg text-stone-500 text-center text-xs">
                    Rundown resmi akan disusun dan difinalisasi bersama MUA pada H-3 acara.
                  </div>
                )}
              </div>

              {/* Upload Bukti Transfer Section */}
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div>
                    <h5 className="font-semibold text-stone-900">Unggah Bukti Transfer</h5>
                    <p className="text-[11px] text-stone-500">
                      Kirimkan bukti pembayaran DP atau pelunasan untuk diverifikasi otomatis
                    </p>
                  </div>

                  <label className="cursor-pointer px-4 py-2 bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploadingReceipt ? 'Memproses...' : 'Pilih Foto Bukti Transfer'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleReceiptUpload}
                      disabled={isUploadingReceipt}
                      className="hidden"
                    />
                  </label>
                </div>

                {uploadNotice && (
                  <p className="text-xs text-emerald-800 bg-emerald-50 p-2 rounded mb-3 border border-emerald-200">
                    {uploadNotice}
                  </p>
                )}

                {selectedBooking.paymentReceiptUrl ? (
                  <div className="flex items-center gap-3 p-3 bg-white rounded-lg border border-stone-200">
                    <img
                      src={selectedBooking.paymentReceiptUrl}
                      alt="Bukti Transfer"
                      className="w-14 h-14 object-cover rounded-md border border-stone-200 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-stone-900 truncate">
                        Bukti Transfer Terlampir
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {selectedBooking.paymentReceiptDate
                          ? formatIndonesianDate(selectedBooking.paymentReceiptDate)
                          : 'Tersimpan'}
                      </p>
                      <span className="text-[10px] text-emerald-700 font-semibold inline-flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        Tersimpan di Sistem
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-stone-400 italic">
                    Belum ada bukti transfer yang diunggah untuk pesanan ini.
                  </p>
                )}
              </div>

              {/* WhatsApp Help CTA */}
              <div className="flex justify-between items-center pt-2">
                <a
                  href={`https://wa.me/${profile.whatsappNumber}?text=${encodeURIComponent(
                    `Halo ${profile.atelierName}, saya ingin menanyakan jadwal pesanan saya dengan kode ${selectedBooking.bookingCode} (${selectedBooking.clientName}).`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-700 hover:text-emerald-800 font-medium"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Konsultasi Pertanyaan via WhatsApp</span>
                </a>

                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-xs font-medium transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
