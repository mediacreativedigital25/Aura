import React from 'react';
import { Booking, MUAProfile, ServiceCategoryItem } from '../types/mua';
import { store } from '../lib/store';
import { formatRupiah, formatIndonesianDate } from '../lib/fonnte';
import {
  EXTRA_MAKEUP_FEE_PER_PERSON,
  getBookingCategoryBreakdown,
  getBookingCategoryLabel,
  resolveBookingCategory,
} from '../lib/bookingCategories';
import { Printer, MessageCircle, Copy, X, CheckCircle2, ShieldCheck } from 'lucide-react';

interface InvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: Booking | null;
  profile: MUAProfile;
  canEdit?: boolean;
  onUpdateBooking?: (booking: Booking) => void;
  variant?: 'public' | 'admin';
  serviceCategories?: ServiceCategoryItem[];
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  isOpen,
  onClose,
  booking,
  profile,
  canEdit = false,
  onUpdateBooking,
  variant = 'public',
  serviceCategories,
}) => {
  const isAdmin = variant === 'admin';
  const [copied, setCopied] = React.useState(false);

  if (!isOpen || !booking) return null;

  const cashAccounts = store.getCashAccounts();
  const bankAccounts = cashAccounts.filter(
    (acc) => acc.type === 'bank' && acc.isActive && acc.showInCheckout !== false
  );
  const qrisAccounts = cashAccounts.filter(
    (acc) =>
      acc.type === 'qris' &&
      acc.isActive &&
      acc.showInCheckout !== false &&
      Boolean(acc.qrisImageUrl)
  );

  const invoiceNumber =
    booking.inCode ||
    `IN${new Date(booking.createdAt).getFullYear()}${String(new Date(booking.createdAt).getMonth() + 1).padStart(2, '0')}${booking.bookingCode.replace(/[^0-9]/g, '').slice(-4) || '0001'}`;

  const category = resolveBookingCategory(booking);
  const activeServiceCategories = Array.isArray(serviceCategories)
    ? serviceCategories.filter((c) => c.isActive)
    : null;
  const categoryLabel = (() => {
    if (activeServiceCategories === null) {
      return getBookingCategoryLabel(category);
    }
    if (activeServiceCategories.length === 0) {
      return '';
    }
    const decorCatObj = activeServiceCategories.find((c) => c.id === 'decor');
    const makeupCatObj = activeServiceCategories.find((c) => c.id === 'makeup');
    if (category === 'both' && decorCatObj && makeupCatObj) {
      return `${decorCatObj.name} & ${makeupCatObj.name}`;
    }
    const exactMatch = activeServiceCategories.find(
      (c) =>
        c.id === booking.bookingCategory ||
        (booking.cartItems || []).some(
          (item) => item.division === c.id || item.name.toLowerCase().includes(c.name.toLowerCase())
        )
    );
    if (exactMatch) return exactMatch.name;
    if (category === 'decor' && decorCatObj) return decorCatObj.name;
    if (category === 'makeup' && makeupCatObj) return makeupCatObj.name;
    return '';
  })();
  const breakdown = getBookingCategoryBreakdown(booking);
  const extraGuests = breakdown.extraMakeupCount;
  const extraGuestTotal = breakdown.extraMakeupAmount;
  const discount = Math.max(0, booking.discount || 0);
  const grossTotal =
    booking.subtotalPrice !== undefined
      ? booking.subtotalPrice
      : booking.totalPrice + discount;
  const netto = Math.max(0, grossTotal - discount);

  const invoiceItems: Array<{
    title: string;
    subtitle: string;
    qty: number;
    unitPrice: number;
    subtotal: number;
  }> = [];

  if (booking.cartItems && booking.cartItems.length > 0) {
    booking.cartItems.forEach((item) => {
      const addonSummary =
        item.addons && item.addons.length > 0
          ? `Add-on: ${item.addons.map((a) => `${a.name} (+${formatRupiah(a.price)})`).join(', ')}`
          : item.division === 'decor'
          ? [
              booking.decorEventType ? `Acara: ${booking.decorEventType}` : null,
              booking.decorWidthMeters ? `Lebar: ${booking.decorWidthMeters} m` : null,
              booking.decorColorTheme ? `Tema: ${booking.decorColorTheme}` : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Layanan dekorasi studio'
          : `Riasan oleh ${profile.artistName}${booking.hairOrHijabStyle ? ` · ${booking.hairOrHijabStyle}` : ''}`;

      invoiceItems.push({
        title: item.name,
        subtitle: addonSummary,
        qty: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
      });
    });
  } else if (category === 'both') {
    const decorUnit = Math.max(0, booking.decorPrice ?? breakdown.decorAmount);
    const makeupUnit = Math.max(0, grossTotal - decorUnit - extraGuestTotal);
    invoiceItems.push({
      title: booking.decorPackageName || `Dekorasi ${booking.decorEventType || 'Acara'}`,
      subtitle: [
        booking.decorEventType ? `Acara: ${booking.decorEventType}` : null,
        booking.decorWidthMeters ? `Lebar: ${booking.decorWidthMeters} meter` : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'Layanan dekorasi pelaminan / backdrop',
      qty: 1,
      unitPrice: decorUnit,
      subtotal: decorUnit,
    });
    invoiceItems.push({
      title: `Paket Make Up (${booking.serviceName})`,
      subtitle: `Riasan eksklusif oleh ${profile.artistName}`,
      qty: 1,
      unitPrice: makeupUnit,
      subtotal: makeupUnit,
    });
  } else if (category === 'decor') {
    const decorUnit = Math.max(0, grossTotal - extraGuestTotal);
    invoiceItems.push({
      title: booking.decorPackageName || booking.serviceName,
      subtitle: [
        booking.decorEventType ? `Dekorasi ${booking.decorEventType}` : 'Layanan Dekorasi',
        booking.decorWidthMeters ? `Lebar ${booking.decorWidthMeters} meter` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      qty: 1,
      unitPrice: decorUnit,
      subtotal: decorUnit,
    });
  } else {
    const makeupUnit = Math.max(0, grossTotal - extraGuestTotal);
    invoiceItems.push({
      title: booking.serviceName,
      subtitle: `Riasan eksklusif oleh ${profile.artistName}`,
      qty: 1,
      unitPrice: makeupUnit,
      subtotal: makeupUnit,
    });
  }

  if (extraGuests > 0) {
    invoiceItems.push({
      title: 'Layanan Rias Tambahan',
      subtitle: 'Tata rias & hijab / hair styling keluarga & pendamping',
      qty: extraGuests,
      unitPrice: EXTRA_MAKEUP_FEE_PER_PERSON,
      subtotal: extraGuestTotal,
    });
  }

  const handleDiscountChange = (rawVal: string) => {
    if (!onUpdateBooking) return;
    const numeric = Math.max(0, Math.min(grossTotal, Number(rawVal.replace(/[^0-9]/g, '')) || 0));
    const nextNetto = Math.max(0, grossTotal - numeric);
    onUpdateBooking({
      ...booking,
      subtotalPrice: grossTotal,
      discount: numeric,
      totalPrice: nextNetto,
    });
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyText = () => {
    const itemLines = invoiceItems
      .map(
        (item, idx) =>
          `${idx + 1}. ${item.title} (Jumlah ${item.qty} x ${formatRupiah(item.unitPrice)}): ${formatRupiah(item.subtotal)}`
      )
      .join('\n');

    const text = `*FAKTUR PENJUALAN RESMI*
*${profile.atelierName}*
----------------------------------------
Nomor Faktur: ${invoiceNumber}
${categoryLabel ? `Kategori    : ${categoryLabel}\n` : ''}${booking.clientCode ? `Nomor Identitas Klien : ${booking.clientCode}\n` : ''}${booking.soCode ? `Nomor Pesanan (SO)    : ${booking.soCode}\n` : ''}${booking.blCode ? `Nomor Booking List    : ${booking.blCode}\n` : ''}Kode Reservasi        : ${booking.bookingCode}
Nama Pemesan: ${booking.clientName}
${booking.partnerName ? `Pasangan    : ${booking.partnerName}\n` : ''}${booking.parentsName ? `Orang Tua / Wali: ${booking.parentsName}\n` : ''}No. Telepon / WhatsApp: +${booking.clientPhone}
${booking.socialMediaHandle ? `Media Sosial: ${booking.socialMediaHandle}\n` : ''}Jadwal Acara: ${formatIndonesianDate(booking.eventDate)} · Akad ${booking.akadTime || '-'} WIB · Kedatangan Tim ${booking.eventTime} WIB
${booking.decorEventType ? `Dekorasi    : ${booking.decorEventType}${booking.decorWidthMeters ? ` (Lebar ${booking.decorWidthMeters} meter)` : ''}\n` : ''}Alamat Lokasi: ${booking.eventLocation}
----------------------------------------
*RINCIAN LAYANAN:*
${itemLines}
----------------------------------------
Total             : ${formatRupiah(grossTotal)}
Diskon            : ${discount > 0 ? `- ${formatRupiah(discount)}` : formatRupiah(0)}
*Netto            : ${formatRupiah(netto)}*
----------------------------------------
*REKENING RESMI STUDIO:*
${
  bankAccounts.length > 0
    ? bankAccounts
        .map(
          (b) =>
            `${b.name}: ${b.accountNumber || '-'}${b.accountHolder ? ` a.n ${b.accountHolder}` : ''}`
        )
        .join('\n')
    : 'Hubungi admin untuk informasi rekening transfer.'
}
----------------------------------------
Terima kasih telah mempercayakan momen berharga Anda pada ${profile.atelierName}.`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleSendWhatsApp = () => {
    const text = `Halo Kak ${booking.clientName}, berikut kami lampirkan ringkasan *Faktur Penjualan Resmi*${categoryLabel ? ` (${categoryLabel})` : ''} untuk jadwal ${booking.serviceName} pada tanggal ${formatIndonesianDate(booking.eventDate)}:

*Nomor Invoice:* ${invoiceNumber}
${categoryLabel ? `*Kategori:* ${categoryLabel}\n` : ''}*Kode Client:* ${booking.clientCode || '-'}
*Total:* ${formatRupiah(grossTotal)}
*Diskon:* ${formatRupiah(discount)}
*Netto:* ${formatRupiah(netto)}

Silakan simpan faktur ini sebagai bukti transaksi resmi ${profile.atelierName}. Terima kasih banyak!`;

    const cleanPhone = booking.clientPhone.replace(/[^0-9]/g, '');
    const finalPhone = cleanPhone.startsWith('0') ? `62${cleanPhone.slice(1)}` : cleanPhone;
    window.open(
      `https://wa.me/${finalPhone}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static ${
        isAdmin ? 'bg-slate-900/50' : 'bg-stone-950/60'
      }`}
    >
      <div
        className={`relative w-full max-w-2xl bg-white shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh] print:max-h-none print:border-none print:shadow-none print:rounded-none print:w-full ${
          isAdmin ? 'rounded-xl border border-[#E6EBF1]' : 'rounded-2xl border border-stone-200/90'
        }`}
      >
        {/* Top Control Bar (Hidden when printing) */}
        <div
          className={`flex items-center justify-between gap-3 shrink-0 print:hidden ${
            isAdmin
              ? 'px-6 py-4 bg-white border-b border-[#F0F0F0] text-[#262626]'
              : 'p-4 bg-stone-900 text-white'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isAdmin ? (
              <div className="w-8 h-8 rounded-lg bg-[#E6F4FF] text-[#1677FF] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
            ) : (
              <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <div className="min-w-0">
              <span
                className={`block truncate ${
                  isAdmin
                    ? 'font-sans text-base font-semibold tracking-tight text-[#262626] leading-snug'
                    : 'text-xs font-semibold tracking-wide'
                }`}
              >
                {isAdmin ? 'Faktur Penjualan & Dokumen Resmi' : 'Faktur Penjualan & Dokumen Resmi Studio'}
              </span>
              {isAdmin && (
                <span className="text-[11px] text-[#8C8C8C] block truncate">
                  {invoiceNumber} · {booking.clientName}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isAdmin
                  ? 'bg-[#1677FF] hover:bg-[#0958D9] text-white'
                  : 'bg-stone-800 hover:bg-stone-700 text-stone-100'
              }`}
              title="Cetak atau simpan sebagai file PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Faktur</span>
            </button>

            <button
              type="button"
              onClick={handleCopyText}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isAdmin
                  ? 'bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959]'
                  : 'bg-stone-800 hover:bg-stone-700 text-stone-100'
              }`}
              title="Salin ringkasan faktur ke clipboard"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copied ? 'Tersalin!' : 'Salin'}</span>
            </button>

            <button
              type="button"
              onClick={handleSendWhatsApp}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isAdmin
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-emerald-700 hover:bg-emerald-600 text-white'
              }`}
              title="Kirim faktur ini ke WhatsApp klien"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kirim WA</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                isAdmin
                  ? 'text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5]'
                  : 'p-1.5 text-stone-400 hover:text-white hover:bg-stone-800'
              }`}
              aria-label="Tutup Faktur"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PRINTABLE INVOICE BODY */}
        <div
          className={`p-6 sm:p-8 font-sans bg-white overflow-y-auto flex-1 print:overflow-visible ${
            isAdmin ? 'text-[#262626] selection:bg-[#E6F4FF]' : 'text-stone-800 selection:bg-stone-200'
          }`}
        >
          {/* Letterhead */}
          <div
            className={`flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b ${
              isAdmin ? 'border-[#E6EBF1]' : 'border-stone-200'
            }`}
          >
            <div className="flex items-start gap-3">
              {profile.brandLogo && (
                <img
                  src={profile.brandLogo}
                  alt={`Logo ${profile.atelierName}`}
                  className="h-12 w-auto max-w-28 object-contain shrink-0 rounded"
                />
              )}
              <div>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight">
                  {profile.atelierName}
                </h1>
                <p className="text-xs text-stone-500 mt-1">
                  Atelier Dekorasi &amp; Tata Rias Pengantin
                </p>
                <p className="text-xs text-stone-500">
                  {profile.studioAddress}, {profile.city}
                </p>
                <p className="text-xs text-stone-500">
                  WhatsApp: +{profile.whatsappNumber} · Instagram: {profile.instagramHandle}
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <span className="inline-block px-3 py-1 bg-stone-100 text-stone-900 text-[10px] uppercase tracking-widest font-bold rounded">
                {categoryLabel ? `FAKTUR PENJUALAN · ${categoryLabel.toUpperCase()}` : 'FAKTUR PENJUALAN'}
              </span>
              <p className="font-mono text-sm font-bold text-stone-900 mt-2">
                {invoiceNumber}
              </p>
              {booking.clientCode && (
                <p className="text-xs text-stone-500">
                  Kode Client: <span className="font-mono font-semibold text-stone-800">{booking.clientCode}</span>
                </p>
              )}
              {booking.soCode && (
                <p className="text-xs text-stone-500">
                  Kode SO / BL: <span className="font-mono font-semibold text-stone-800">{booking.soCode}{booking.blCode ? ` / ${booking.blCode}` : ''}</span>
                </p>
              )}
              <p className="text-xs text-stone-500">
                Diterbitkan: {formatIndonesianDate(booking.inCreatedAt || booking.createdAt)}
              </p>
            </div>
          </div>

          {/* Client & Event Data Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 py-6 border-b border-stone-200 text-xs">
            <div>
              <span className="text-[10px] uppercase font-semibold text-stone-400 tracking-wider block mb-1">
                Data Klien &amp; Keluarga
              </span>
              <p className="font-semibold text-stone-900 text-sm">
                {booking.clientName}
                {booking.partnerName ? ` & ${booking.partnerName}` : ''}
              </p>
              {booking.parentsName && (
                <p className="text-stone-600 mt-0.5">Ortu: {booking.parentsName}</p>
              )}
              <p className="text-stone-600 mt-0.5">No. HP: +{booking.clientPhone}</p>
              {booking.socialMediaHandle && (
                <p className="text-stone-600">Sosmed: {booking.socialMediaHandle}</p>
              )}
              {booking.clientEmail && <p className="text-stone-600">Email: {booking.clientEmail}</p>}
              {booking.assignedAssistant && (
                <p className="text-stone-700 mt-1 pt-1 border-t border-stone-100">
                  <span className="font-medium">Asisten / Tim:</span> {booking.assignedAssistant}
                </p>
              )}
            </div>

            <div>
              <span className="text-[10px] uppercase font-semibold text-stone-400 tracking-wider block mb-1">
                Waktu, Dekorasi &amp; Alamat Acara
              </span>
              <p className="font-semibold text-stone-900 text-sm">
                {formatIndonesianDate(booking.eventDate)}
              </p>
              <p className="text-stone-600 mt-0.5">
                {booking.akadTime ? `Akad Nikah: ${booking.akadTime} WIB · ` : ''}
                Mulai: {booking.eventTime} WIB
                {booking.readyTime ? ` · Target Ready: ${booking.readyTime} WIB` : ''}
              </p>
              {booking.hairOrHijabStyle && (
                <p className="text-stone-600 mt-0.5">Gaya: {booking.hairOrHijabStyle}</p>
              )}
              {booking.decorEventType && (
                <p className="text-stone-700 font-medium mt-0.5">
                  Dekorasi: {booking.decorEventType}
                  {booking.decorWidthMeters ? ` (${booking.decorWidthMeters} meter)` : ''}
                  {booking.decorColorTheme ? ` · Tema ${booking.decorColorTheme}` : ''}
                </p>
              )}
              {booking.decorLoadingTime && (
                <p className="text-stone-600 mt-0.5">
                  Loading Barang: {booking.decorLoadingTime}
                </p>
              )}
              <p className="text-stone-600 leading-snug mt-0.5">{booking.eventLocation}</p>
              {booking.skinNotes && (
                <p className="text-stone-500 mt-0.5 text-[11px]">
                  Kondisi Kulit: {booking.skinNotes}
                </p>
              )}
              {booking.notes && (
                <p className="text-stone-500 italic mt-1 pt-1 border-t border-stone-100 text-[11px]">
                  Catatan: {booking.notes}
                </p>
              )}
            </div>
          </div>

          {/* Faktur Penjualan Table: No | Layanan | Qty | Harga | Jumlah */}
          <div className="py-6 border-b border-stone-200">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs uppercase font-bold text-stone-900 tracking-wider">
                {categoryLabel ? `Faktur Penjualan (${categoryLabel})` : 'Faktur Penjualan'}
              </span>
              <span className="text-[11px] font-mono text-stone-500">
                {invoiceNumber}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-y border-stone-300 bg-stone-50 text-stone-600 uppercase tracking-wider text-[10px] text-left">
                    <th className="py-2.5 px-2.5 font-semibold w-10">No</th>
                    <th className="py-2.5 px-2.5 font-semibold">Layanan</th>
                    <th className="py-2.5 px-2.5 font-semibold text-center w-16">Qty</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">Harga</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-stone-800">
                  {invoiceItems.map((item, idx) => (
                    <tr key={`${item.title}-${idx}`}>
                      <td className="py-3 px-2.5 align-top tabular-nums text-stone-500">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-2.5 align-top">
                        <p className="font-semibold text-stone-900">{item.title}</p>
                        <p className="text-[11px] text-stone-500">{item.subtitle}</p>
                      </td>
                      <td className="py-3 px-2.5 align-top text-center tabular-nums">
                        {item.qty}
                      </td>
                      <td className="py-3 px-2.5 align-top text-right tabular-nums whitespace-nowrap">
                        {formatRupiah(item.unitPrice)}
                      </td>
                      <td className="py-3 px-2.5 align-top text-right font-medium tabular-nums whitespace-nowrap">
                        {formatRupiah(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Summary Block: Total | Diskon | Netto */}
            <div className="mt-5 pt-4 border-t border-stone-200 flex flex-col items-end text-xs space-y-2">
              <div className="flex justify-between items-center w-full sm:w-72 text-stone-700">
                <span className="font-medium">Total</span>
                <span className="font-semibold tabular-nums text-stone-900">
                  {formatRupiah(grossTotal)}
                </span>
              </div>

              <div className="flex justify-between items-center w-full sm:w-72 text-stone-700">
                <span className="font-medium">Diskon</span>
                {canEdit && onUpdateBooking ? (
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center border border-stone-200 rounded-md px-2 py-1 bg-stone-50 print:hidden">
                      <span className="text-[11px] text-stone-400 mr-1">Rp</span>
                      <input
                        type="number"
                        min={0}
                        max={grossTotal}
                        step={50000}
                        value={discount}
                        onChange={(e) => handleDiscountChange(e.target.value)}
                        className="w-24 text-right bg-transparent font-sans text-xs text-stone-900 focus:outline-none tabular-nums"
                        aria-label="Diskon"
                      />
                    </div>
                    <span className="hidden print:inline font-medium tabular-nums">
                      {discount > 0 ? `- ${formatRupiah(discount)}` : formatRupiah(0)}
                    </span>
                  </div>
                ) : (
                  <span className="font-medium tabular-nums">
                    {discount > 0 ? `- ${formatRupiah(discount)}` : formatRupiah(0)}
                  </span>
                )}
              </div>

              <div className="flex justify-between items-center w-full sm:w-72 pt-2 border-t border-stone-300 text-stone-900 font-bold text-sm">
                <span>Netto</span>
                <span className="tabular-nums text-stone-900">{formatRupiah(netto)}</span>
              </div>
            </div>
          </div>

          {/* Payment & Terms Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 text-xs">
            <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80">
              <span className="font-semibold text-stone-800 block mb-1">Rekening Pembayaran Studio:</span>
              <div className="space-y-1 text-stone-600 text-[11px]">
                {bankAccounts.length > 0 ? (
                  bankAccounts.map((b) => (
                    <p key={b.id}>
                      <span className="font-medium text-stone-800">{b.name}:</span>{' '}
                      {b.accountNumber || '-'} {b.accountHolder ? `a.n ${b.accountHolder}` : ''}
                    </p>
                  ))
                ) : (
                  <p className="text-stone-500 italic">
                    {qrisAccounts.length > 0
                      ? 'Pembayaran tersedia melalui QRIS di bawah ini.'
                      : 'Hubungi admin untuk informasi rekening transfer.'}
                  </p>
                )}
              </div>
              {qrisAccounts.length > 0 && (
                <div className="mt-2.5 pt-2.5 border-t border-stone-200/70 flex items-center gap-2.5">
                  <img
                    src={qrisAccounts[0].qrisImageUrl}
                    alt={`QRIS ${qrisAccounts[0].name}`}
                    className="w-16 h-16 rounded-lg border border-stone-200 bg-white object-contain shrink-0"
                  />
                  <div className="text-[10px] text-stone-600 leading-snug">
                    <span className="font-semibold text-stone-800 block">
                      {qrisAccounts[0].name}
                    </span>
                    {qrisAccounts[0].accountHolder && (
                      <span className="block">{qrisAccounts[0].accountHolder}</span>
                    )}
                    <span className="block text-stone-500">Scan QRIS untuk pembayaran instan</span>
                  </div>
                </div>
              )}
              <p className="mt-2 text-[10px] text-stone-500 italic">
                *Mohon cantumkan nomor invoice ({invoiceNumber}) pada berita transfer.
              </p>
            </div>

            <div className="flex flex-col justify-between">
              <div className="text-[11px] text-stone-500 space-y-1">
                <p className="font-medium text-stone-700">Ketentuan Studio:</p>
                {Array.isArray(profile.termsAndConditions) && profile.termsAndConditions.length > 0 ? (
                  profile.termsAndConditions.slice(0, 3).map((term, idx) => (
                    <p key={idx}>{idx + 1}. {term}</p>
                  ))
                ) : (
                  <>
                    <p>1. Jadwal terkunci resmi berdasarkan Booking List yang terkonfirmasi.</p>
                    <p>2. Pencatatan pembayaran dan bukti transfer dikelola pada menu Pembayaran.</p>
                    <p>3. Reschedule diperkenankan maksimal 1x hingga H-14 acara.</p>
                  </>
                )}
              </div>

              {/* Digital Signature & Seal */}
              <div className="mt-4 pt-2 flex items-center justify-between border-t border-stone-100">
                <div className="flex items-center gap-1.5 text-emerald-700 text-[11px] font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>SISTEM TERVERIFIKASI</span>
                </div>
                <div className="text-right">
                  <p className="font-serif italic text-stone-800 text-xs">{profile.artistName}</p>
                  <p className="text-[10px] text-stone-400">Lead Makeup Artist</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Close Button (Hidden when printing) */}
        <div
          className={`flex justify-end shrink-0 print:hidden ${
            isAdmin
              ? 'px-6 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0]'
              : 'p-4 bg-stone-50 border-t border-stone-200'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors ${
              isAdmin
                ? 'bg-white border border-[#D9D9D9] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                : 'bg-stone-900 hover:bg-stone-800 text-white'
            }`}
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
