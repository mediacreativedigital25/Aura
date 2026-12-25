import React from 'react';
import { Booking, MUAProfile, ServiceCategoryItem } from '../types/mua';
import { store } from '../lib/store';
import { formatRupiah, formatIndonesianDate } from '../lib/fonnte';
import { getTenantTimezoneAbbr } from '../lib/timezone';
import {
  EXTRA_MAKEUP_FEE_PER_PERSON,
  getBookingCategoryBreakdown,
  getBookingCategoryLabel,
  resolveBookingCategory,
} from '../lib/bookingCategories';
import { getDocumentPaperMeta, triggerIsolatedDocumentPrint } from '../lib/documentTemplates';
import { DocumentPrintPortal, InvoiceDocumentPaper } from './common/PrintableDocumentTemplates';
import { Printer, MessageCircle, Copy, X, ShieldCheck } from 'lucide-react';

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
  const [effectiveTemplate, setEffectiveTemplate] = React.useState(
    () => store.getEffectiveDocumentTemplate('invoice').template
  );

  React.useEffect(() => {
    const refreshTemplate = () => {
      setEffectiveTemplate(store.getEffectiveDocumentTemplate('invoice').template);
    };
    if (isOpen) {
      refreshTemplate();
    }
    window.addEventListener('aura_storage_updated', refreshTemplate);
    return () => window.removeEventListener('aura_storage_updated', refreshTemplate);
  }, [isOpen]);

  if (!isOpen || !booking) return null;

  const cashAccounts = store.getCashAccounts();
  const bankAccounts = cashAccounts.filter(
    (acc) => acc.type === 'bank' && acc.isActive && acc.showInCheckout !== false
  );
  const paperMeta = getDocumentPaperMeta(effectiveTemplate.paperSize);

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
              .join(' · ') || 'Layanan dekorasi'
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
      subtitle:
        [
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

  const handlePrint = () => {
    triggerIsolatedDocumentPrint(effectiveTemplate.paperSize);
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
${booking.socialMediaHandle ? `Media Sosial: ${booking.socialMediaHandle}\n` : ''}Jadwal Acara: ${formatIndonesianDate(booking.eventDate)} · Akad ${booking.akadTime || '-'} ${getTenantTimezoneAbbr(profile)} · Kedatangan Tim ${booking.eventTime} ${getTenantTimezoneAbbr(profile)}
${booking.decorEventType ? `Dekorasi    : ${booking.decorEventType}${booking.decorWidthMeters ? ` (Lebar ${booking.decorWidthMeters} meter)` : ''}\n` : ''}Alamat Lokasi: ${booking.eventLocation}
----------------------------------------
*RINCIAN LAYANAN:*
${itemLines}
----------------------------------------
Total             : ${formatRupiah(grossTotal)}
Diskon            : ${discount > 0 ? `- ${formatRupiah(discount)}` : formatRupiah(0)}
*Netto            : ${formatRupiah(netto)}*
----------------------------------------
*REKENING PEMBAYARAN RESMI:*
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
    <>
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs overflow-y-auto print:hidden ${
          isAdmin ? 'bg-slate-900/50' : 'bg-stone-950/60'
        }`}
      >
        <div
          className={`relative w-full max-w-3xl bg-white shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh] ${
            isAdmin ? 'rounded-xl border border-[#E6EBF1]' : 'rounded-2xl border border-stone-200/90'
          }`}
        >
          {/* Top Control Bar */}
          <div
            className={`flex items-center justify-between gap-3 shrink-0 ${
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
                  Faktur Penjualan &amp; Dokumen Resmi
                </span>
                <span
                  className={`text-[11px] block truncate ${
                    isAdmin ? 'text-[#8C8C8C]' : 'text-stone-300'
                  }`}
                >
                  {invoiceNumber} · {booking.clientName} · Kertas {paperMeta.label}
                </span>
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
                title={`Cetak faktur format ${paperMeta.label}`}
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

          {/* Printable Paper Preview */}
          <div
            className={`overflow-y-auto flex-1 ${
              effectiveTemplate.paperSize === 'a4'
                ? 'bg-white'
                : 'bg-[#F5F7FA] p-4 sm:p-6'
            }`}
          >
            <div
              className={
                effectiveTemplate.paperSize === 'thermal80'
                  ? 'max-w-[340px] mx-auto bg-white shadow-sm border border-[#E6EBF1] rounded-lg overflow-hidden'
                  : effectiveTemplate.paperSize === 'a5'
                  ? 'max-w-[540px] mx-auto bg-white shadow-sm border border-[#E6EBF1] rounded-lg overflow-hidden'
                  : 'w-full bg-white'
              }
            >
              <InvoiceDocumentPaper
                template={effectiveTemplate}
                booking={booking}
                profile={profile}
                cashAccounts={cashAccounts}
                serviceCategories={serviceCategories}
                canEditDiscount={canEdit}
                onUpdateBooking={onUpdateBooking}
              />
            </div>
          </div>

          {/* Bottom Close Button */}
          <div
            className={`flex justify-end shrink-0 ${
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

      {/* Isolated Print Host Portal (Rendered cleanly on document.body during print) */}
      <DocumentPrintPortal>
        <InvoiceDocumentPaper
          template={effectiveTemplate}
          booking={booking}
          profile={profile}
          cashAccounts={cashAccounts}
          serviceCategories={serviceCategories}
          canEditDiscount={false}
        />
      </DocumentPrintPortal>
    </>
  );
};
