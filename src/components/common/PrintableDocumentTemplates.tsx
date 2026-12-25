import React from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2 } from 'lucide-react';
import type {
  Booking,
  CashBankAccount,
  DocumentStyleTemplate,
  MUAProfile,
  PaymentTransaction,
  ServiceCategoryItem,
} from '../../types/mua';
import {
  EXTRA_MAKEUP_FEE_PER_PERSON,
  getBookingCategoryBreakdown,
  getBookingCategoryLabel,
  resolveBookingCategory,
} from '../../lib/bookingCategories';
import { formatIndonesianDate, formatRupiah } from '../../lib/fonnte';
import { getDocumentFontCss } from '../../lib/documentTemplates';
import { getTenantTimezoneAbbr } from '../../lib/timezone';
import { RupiahInput } from './RupiahInput';

export const DocumentPrintPortal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (typeof document === 'undefined') return null;
  let host = document.getElementById('doc-print-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'doc-print-host';
    host.className = 'hidden print:block';
    document.body.appendChild(host);
  }
  return createPortal(children, host);
};

interface DocumentHeaderBlockProps {
  template: DocumentStyleTemplate;
  profile: MUAProfile;
  badgeText: string;
  docCode: string;
  dateText: string;
  metaLines?: Array<{ label: string; value: string }>;
}

const DocumentHeaderBlock: React.FC<DocumentHeaderBlockProps> = ({
  template,
  profile,
  badgeText,
  docCode,
  dateText,
  metaLines = [],
}) => {
  const isThermal = template.paperSize === 'thermal80';
  const isA5 = template.paperSize === 'a5';
  const logoSrc = template.customLogoUrl?.trim() || profile.brandLogo || '';
  const subtitle = template.headerSubtitle?.trim() || 'Atelier Dekorasi & Tata Rias Pengantin';
  const accent = template.accentColor || '#1C1917';

  if (isThermal) {
    return (
      <div className="pb-3 mb-3 border-b border-dashed border-stone-400 text-center space-y-1">
        {template.showLogo && logoSrc && (
          <img
            src={logoSrc}
            alt={`Logo ${profile.atelierName}`}
            className="h-9 w-auto max-w-28 object-contain mx-auto mb-1"
          />
        )}
        <h1 className="text-sm font-bold uppercase tracking-wide text-stone-900 leading-tight">
          {profile.atelierName}
        </h1>
        {subtitle && <p className="text-[10px] text-stone-600 leading-tight">{subtitle}</p>}
        {(profile.studioAddress || profile.city) && (
          <p className="text-[9px] text-stone-500 leading-tight">
            {[profile.studioAddress, profile.city].filter(Boolean).join(', ')}
          </p>
        )}
        {profile.whatsappNumber && (
          <p className="text-[9px] text-stone-500">WA: +{profile.whatsappNumber}</p>
        )}
        {template.headerNote && (
          <p className="text-[9px] italic text-stone-600 pt-0.5">{template.headerNote}</p>
        )}
        <div className="pt-2 mt-2 border-t border-dashed border-stone-300 text-left space-y-0.5">
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold" style={{ color: accent }}>
            <span className="uppercase">{badgeText}</span>
            <span className="font-mono tabular-nums">{docCode}</span>
          </div>
          <p className="text-[9px] text-stone-500">Tanggal: {dateText}</p>
          {metaLines.map((line) => (
            <p key={line.label} className="text-[9px] text-stone-600">
              {line.label}: <span className="font-semibold text-stone-900">{line.value}</span>
            </p>
          ))}
        </div>
      </div>
    );
  }

  if (template.headerLayout === 'centered') {
    return (
      <div
        className={`pb-5 mb-5 border-b-2 text-center ${isA5 ? 'pb-4 mb-4' : ''}`}
        style={{ borderColor: accent }}
      >
        {template.showLogo && logoSrc && (
          <img
            src={logoSrc}
            alt={`Logo ${profile.atelierName}`}
            className={`${isA5 ? 'h-10' : 'h-14'} w-auto max-w-36 object-contain mx-auto mb-2.5 rounded`}
          />
        )}
        <h1
          className={`${
            isA5 ? 'text-xl' : 'text-2xl sm:text-3xl'
          } font-bold text-stone-900 tracking-tight`}
        >
          {profile.atelierName}
        </h1>
        {subtitle && <p className="text-xs text-stone-500 mt-0.5">{subtitle}</p>}
        <p className="text-[11px] text-stone-500 mt-0.5">
          {[profile.studioAddress, profile.city].filter(Boolean).join(', ')}
          {profile.whatsappNumber ? ` · WA +${profile.whatsappNumber}` : ''}
          {profile.instagramHandle ? ` · ${profile.instagramHandle}` : ''}
        </p>
        {template.headerNote && (
          <p className="text-[11px] text-stone-600 mt-1 italic">{template.headerNote}</p>
        )}

        <div className="mt-4 pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 text-left">
          <div className="flex items-center gap-2">
            <span
              className="inline-block px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest rounded text-white"
              style={{ backgroundColor: accent }}
            >
              {badgeText}
            </span>
            <span className="font-mono text-xs font-bold text-stone-900 tabular-nums">{docCode}</span>
          </div>
          <div className="text-[11px] text-stone-500 flex flex-wrap items-center gap-3">
            <span>Diterbitkan: {dateText}</span>
            {metaLines.map((line) => (
              <span key={line.label}>
                {line.label}: <strong className="font-mono text-stone-800">{line.value}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (template.headerLayout === 'minimal') {
    return (
      <div
        className={`pb-4 mb-4 border-b flex items-center justify-between gap-4`}
        style={{ borderColor: accent }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {template.showLogo && logoSrc && (
            <img
              src={logoSrc}
              alt={`Logo ${profile.atelierName}`}
              className="h-9 w-auto max-w-24 object-contain shrink-0 rounded"
            />
          )}
          <div className="min-w-0">
            <h1 className={`${isA5 ? 'text-base' : 'text-lg'} font-bold text-stone-900 truncate`}>
              {profile.atelierName}
            </h1>
            <p className="text-[11px] text-stone-500 truncate">
              {profile.city} {profile.whatsappNumber ? `· +${profile.whatsappNumber}` : ''}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: accent }}>
            {badgeText}
          </p>
          <p className="font-mono text-xs font-bold text-stone-900 tabular-nums">{docCode}</p>
          <p className="text-[10px] text-stone-500">{dateText}</p>
        </div>
      </div>
    );
  }

  // Default: 'split' (Kiri–Kanan)
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
        isA5 ? 'pb-4 mb-4' : 'pb-6 mb-6'
      } border-b-2`}
      style={{ borderColor: accent }}
    >
      <div className="flex items-start gap-3">
        {template.showLogo && logoSrc && (
          <img
            src={logoSrc}
            alt={`Logo ${profile.atelierName}`}
            className={`${isA5 ? 'h-10 max-w-24' : 'h-12 max-w-28'} w-auto object-contain shrink-0 rounded`}
          />
        )}
        <div>
          <h1
            className={`${
              isA5 ? 'text-xl' : 'text-2xl sm:text-3xl'
            } font-bold text-stone-900 tracking-tight leading-tight`}
          >
            {profile.atelierName}
          </h1>
          {subtitle && <p className="text-xs text-stone-500 mt-0.5">{subtitle}</p>}
          {(profile.studioAddress || profile.city) && (
            <p className="text-[11px] text-stone-500 mt-0.5">
              {[profile.studioAddress, profile.city].filter(Boolean).join(', ')}
            </p>
          )}
          <p className="text-[11px] text-stone-500">
            {profile.whatsappNumber ? `WhatsApp: +${profile.whatsappNumber}` : ''}
            {profile.whatsappNumber && profile.instagramHandle ? ' · ' : ''}
            {profile.instagramHandle ? `Instagram: ${profile.instagramHandle}` : ''}
          </p>
          {template.headerNote && (
            <p className="text-[11px] text-stone-600 mt-1 italic">{template.headerNote}</p>
          )}
        </div>
      </div>

      <div className="text-left sm:text-right shrink-0">
        <span
          className="inline-block px-2.5 py-1 text-[10px] uppercase tracking-widest font-bold rounded text-white"
          style={{ backgroundColor: accent }}
        >
          {badgeText}
        </span>
        <p className="font-mono text-sm font-bold text-stone-900 mt-2 tabular-nums">{docCode}</p>
        {metaLines.map((line) => (
          <p key={line.label} className="text-[11px] text-stone-500">
            {line.label}: <span className="font-mono font-semibold text-stone-800">{line.value}</span>
          </p>
        ))}
        <p className="text-[11px] text-stone-500">Diterbitkan: {dateText}</p>
      </div>
    </div>
  );
};

const DocumentSignatureAndStampBlock: React.FC<{
  template: DocumentStyleTemplate;
  profile: MUAProfile;
}> = ({ template, profile }) => {
  const isThermal = template.paperSize === 'thermal80';
  const accent = template.accentColor || '#1C1917';
  const signerName = template.signerName?.trim() || profile.artistName || profile.atelierName;
  const signerTitle = template.signerTitle?.trim() || 'Penanggung Jawab';
  const stampLabel = template.stampLabel?.trim() || 'DOKUMEN RESMI';

  if (!template.showStamp && !template.showSignature && !template.footerNote) {
    return null;
  }

  return (
    <div
      className={`${
        isThermal ? 'pt-3 mt-3 border-t border-dashed border-stone-400 space-y-2' : 'pt-5 mt-5 border-t border-stone-200 space-y-3'
      }`}
    >
      {(template.showStamp || template.showSignature) && (
        <div
          className={`flex ${
            isThermal ? 'flex-col items-center text-center gap-2' : 'items-end justify-between gap-6'
          }`}
        >
          {!isThermal && (
            <div className="flex items-center gap-1.5 text-emerald-700 text-[11px] font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>DOKUMEN TERVERIFIKASI SISTEM</span>
            </div>
          )}

          <div className={`relative flex items-end gap-4 ${isThermal ? 'justify-center' : 'ml-auto'}`}>
            {template.showStamp && (
              <div className="shrink-0 flex items-center justify-center">
                {template.stampUrl ? (
                  <img
                    src={template.stampUrl}
                    alt="Stempel Resmi"
                    className={`${
                      isThermal ? 'h-12 w-12' : 'h-16 w-16'
                    } object-contain -rotate-6 opacity-90 select-none`}
                  />
                ) : (
                  <div
                    className={`${
                      isThermal ? 'w-14 h-14 text-[8px]' : 'w-16 h-16 text-[9px]'
                    } rounded-full border-2 border-dashed flex flex-col items-center justify-center text-center font-bold uppercase tracking-wider -rotate-12 opacity-85 px-1`}
                    style={{ borderColor: accent, color: accent }}
                  >
                    <span className="leading-tight">{stampLabel}</span>
                    <span className="text-[7px] font-normal opacity-80 truncate max-w-full mt-0.5">
                      {profile.atelierName}
                    </span>
                  </div>
                )}
              </div>
            )}

            {template.showSignature && (
              <div className={isThermal ? 'text-center' : 'text-right min-w-[140px]'}>
                {template.signatureUrl ? (
                  <img
                    src={template.signatureUrl}
                    alt={`Tanda tangan ${signerName}`}
                    className={`${
                      isThermal ? 'h-10 mx-auto' : 'h-12 ml-auto'
                    } w-auto max-w-36 object-contain mb-1`}
                  />
                ) : (
                  <div className={`${isThermal ? 'h-6' : 'h-8'} flex items-end justify-end`}>
                    <span className="font-serif italic text-stone-700 text-sm">{signerName}</span>
                  </div>
                )}
                <div className="border-t border-stone-300 pt-1">
                  <p className="text-xs font-semibold text-stone-900">{signerName}</p>
                  <p className="text-[10px] text-stone-500">{signerTitle}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {template.footerNote && (
        <p
          className={`${
            isThermal ? 'text-[9px] text-center' : 'text-[11px] text-center'
          } text-stone-500 italic pt-1`}
        >
          {template.footerNote}
        </p>
      )}
    </div>
  );
};

export interface InvoiceDocumentPaperProps {
  template: DocumentStyleTemplate;
  booking: Booking;
  profile: MUAProfile;
  cashAccounts?: CashBankAccount[];
  serviceCategories?: ServiceCategoryItem[];
  canEditDiscount?: boolean;
  onUpdateBooking?: (booking: Booking) => void;
}

export const InvoiceDocumentPaper: React.FC<InvoiceDocumentPaperProps> = ({
  template,
  booking,
  profile,
  cashAccounts = [],
  serviceCategories,
  canEditDiscount = false,
  onUpdateBooking,
}) => {
  const isThermal = template.paperSize === 'thermal80';
  const isA5 = template.paperSize === 'a5';
  const accent = template.accentColor || '#1C1917';
  const fontFamilyCss = getDocumentFontCss(template.fontFamily);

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
    `IN${new Date(booking.createdAt).getFullYear()}${String(
      new Date(booking.createdAt).getMonth() + 1
    ).padStart(2, '0')}${booking.bookingCode.replace(/[^0-9]/g, '').slice(-4) || '0001'}`;

  const category = resolveBookingCategory(booking);
  const activeServiceCategories = Array.isArray(serviceCategories)
    ? serviceCategories.filter((c) => c.isActive)
    : null;
  const categoryLabel = (() => {
    if (activeServiceCategories === null) {
      return getBookingCategoryLabel(category);
    }
    if (activeServiceCategories.length === 0) return '';
    const decorCatObj = activeServiceCategories.find((c) => c.id === 'decor');
    const makeupCatObj = activeServiceCategories.find((c) => c.id === 'makeup');
    if (category === 'both' && decorCatObj && makeupCatObj) {
      return `${decorCatObj.name} & ${makeupCatObj.name}`;
    }
    const exactMatch = activeServiceCategories.find(
      (c) =>
        c.id === booking.bookingCategory ||
        (booking.cartItems || []).some(
          (item) =>
            item.division === c.id || item.name.toLowerCase().includes(c.name.toLowerCase())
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
          : `Riasan oleh ${profile.artistName}${
              booking.hairOrHijabStyle ? ` · ${booking.hairOrHijabStyle}` : ''
            }`;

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

  const handleDiscountChange = (rawVal: string) => {
    if (!onUpdateBooking) return;
    const numeric = Math.max(
      0,
      Math.min(grossTotal, Number(rawVal.replace(/[^0-9]/g, '')) || 0)
    );
    const nextNetto = Math.max(0, grossTotal - numeric);
    onUpdateBooking({
      ...booking,
      subtotalPrice: grossTotal,
      discount: numeric,
      totalPrice: nextNetto,
    });
  };

  const metaLines: Array<{ label: string; value: string }> = [];
  if (booking.clientCode) metaLines.push({ label: 'Kode Client', value: booking.clientCode });
  if (booking.soCode) {
    metaLines.push({
      label: 'Kode SO/BL',
      value: `${booking.soCode}${booking.blCode ? ` / ${booking.blCode}` : ''}`,
    });
  }

  return (
    <div
      style={{ fontFamily: fontFamilyCss }}
      className={`bg-white text-stone-800 ${
        isThermal
          ? 'p-3.5 text-[10px] leading-snug max-w-[320px] mx-auto'
          : isA5
          ? 'p-5 text-[11px] leading-relaxed'
          : 'p-6 sm:p-8 text-xs leading-relaxed'
      }`}
    >
      <DocumentHeaderBlock
        template={template}
        profile={profile}
        badgeText={
          categoryLabel ? `FAKTUR PENJUALAN · ${categoryLabel.toUpperCase()}` : 'FAKTUR PENJUALAN'
        }
        docCode={invoiceNumber}
        dateText={formatIndonesianDate(booking.inCreatedAt || booking.createdAt)}
        metaLines={metaLines}
      />

      {/* Client & Event Grid */}
      {isThermal ? (
        <div className="pb-2.5 mb-2.5 border-b border-dashed border-stone-300 space-y-1 text-[10px]">
          <p className="font-bold text-stone-900">
            Klien: {booking.clientName}
            {booking.partnerName ? ` & ${booking.partnerName}` : ''}
          </p>
          <p className="text-stone-600">HP: +{booking.clientPhone}</p>
          <p className="text-stone-600">
            Acara: {formatIndonesianDate(booking.eventDate)} · {booking.eventTime}{' '}
            {getTenantTimezoneAbbr(profile)}
          </p>
          <p className="text-stone-600">{booking.eventLocation}</p>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            isA5 ? 'gap-3 pb-4 mb-4' : 'gap-4 sm:gap-6 pb-5 mb-5'
          } border-b border-stone-200`}
        >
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
              {booking.akadTime
                ? `Akad Nikah: ${booking.akadTime} ${getTenantTimezoneAbbr(profile)} · `
                : ''}
              Mulai: {booking.eventTime} {getTenantTimezoneAbbr(profile)}
              {booking.readyTime
                ? ` · Target Ready: ${booking.readyTime} ${getTenantTimezoneAbbr(profile)}`
                : ''}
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
              <p className="text-stone-600 mt-0.5">Loading Barang: {booking.decorLoadingTime}</p>
            )}
            <p className="text-stone-600 leading-snug mt-0.5">{booking.eventLocation}</p>
            {template.showLineItemNotes && booking.notes && (
              <p className="text-stone-500 italic mt-1 pt-1 border-t border-stone-100 text-[11px]">
                Catatan: {booking.notes}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Items Section */}
      {isThermal ? (
        <div className="pb-2.5 mb-2.5 border-b border-dashed border-stone-300 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-900">
            Rincian Layanan
          </p>
          {invoiceItems.map((item, idx) => (
            <div key={`${item.title}-${idx}`} className="space-y-0.5">
              <p className="font-semibold text-stone-900">{item.title}</p>
              {template.showLineItemNotes && item.subtitle && (
                <p className="text-[9px] text-stone-500">{item.subtitle}</p>
              )}
              <div className="flex justify-between text-[10px] tabular-nums text-stone-700">
                <span>
                  {item.qty} × {formatRupiah(item.unitPrice)}
                </span>
                <span className="font-semibold text-stone-900">{formatRupiah(item.subtotal)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={`${isA5 ? 'pb-4 mb-4' : 'pb-5 mb-5'} border-b border-stone-200`}>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs uppercase font-bold text-stone-900 tracking-wider">
              {categoryLabel ? `Faktur Penjualan (${categoryLabel})` : 'Faktur Penjualan'}
            </span>
            <span className="text-[11px] font-mono text-stone-500 tabular-nums">
              {invoiceNumber}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr
                  className="border-y text-white uppercase tracking-wider text-[10px] text-left"
                  style={{
                    backgroundColor: template.preset === 'modern' ? accent : '#F5F5F4',
                    color: template.preset === 'modern' ? '#FFFFFF' : '#57534E',
                    borderColor: accent,
                  }}
                >
                  <th className="py-2 px-2.5 font-semibold w-9">No</th>
                  <th className="py-2 px-2.5 font-semibold">Layanan</th>
                  <th className="py-2 px-2.5 font-semibold text-center w-14">Qty</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Harga</th>
                  <th className="py-2 px-2.5 font-semibold text-right">Jumlah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-stone-800">
                {invoiceItems.map((item, idx) => (
                  <tr key={`${item.title}-${idx}`}>
                    <td className="py-2.5 px-2.5 align-top tabular-nums text-stone-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-2.5 align-top">
                      <p className="font-semibold text-stone-900">{item.title}</p>
                      {template.showLineItemNotes && item.subtitle && (
                        <p className="text-[11px] text-stone-500">{item.subtitle}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 align-top text-center tabular-nums">{item.qty}</td>
                    <td className="py-2.5 px-2.5 align-top text-right tabular-nums whitespace-nowrap">
                      {formatRupiah(item.unitPrice)}
                    </td>
                    <td className="py-2.5 px-2.5 align-top text-right font-medium tabular-nums whitespace-nowrap">
                      {formatRupiah(item.subtotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Totals */}
      <div
        className={`flex flex-col ${
          isThermal ? 'items-stretch space-y-1 text-[10px]' : 'items-end space-y-1.5 text-xs'
        }`}
      >
        <div
          className={`flex justify-between items-center ${
            isThermal ? 'w-full' : 'w-full sm:w-72'
          } text-stone-700`}
        >
          <span className="font-medium">Total</span>
          <span className="font-semibold tabular-nums text-stone-900">
            {formatRupiah(grossTotal)}
          </span>
        </div>

        <div
          className={`flex justify-between items-center ${
            isThermal ? 'w-full' : 'w-full sm:w-72'
          } text-stone-700`}
        >
          <span className="font-medium">Diskon</span>
          {canEditDiscount && onUpdateBooking ? (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center border border-stone-200 rounded-md px-2 py-1 bg-stone-50 print:hidden">
                <span className="text-[11px] text-stone-400 mr-1">Rp</span>
                <RupiahInput
                  maxAmount={grossTotal}
                  value={discount}
                  onValueChange={(val) => handleDiscountChange(String(val === '' ? 0 : val))}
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

        <div
          className={`flex justify-between items-center ${
            isThermal ? 'w-full pt-1.5 text-xs' : 'w-full sm:w-72 pt-2 text-sm'
          } border-t font-bold`}
          style={{ borderColor: accent, color: accent }}
        >
          <span>Netto</span>
          <span className="tabular-nums">{formatRupiah(netto)}</span>
        </div>
      </div>

      {/* Bank & Terms Section */}
      {(template.showBankDetails || template.showTerms) && (
        <div
          className={`${
            isThermal
              ? 'mt-3 pt-2.5 border-t border-dashed border-stone-300 space-y-2 text-[9px]'
              : `grid grid-cols-1 ${
                  template.showBankDetails && template.showTerms ? 'sm:grid-cols-2' : ''
                } gap-4 pt-5 mt-5 border-t border-stone-200 text-xs`
          }`}
        >
          {template.showBankDetails && (
            <div
              className={
                isThermal
                  ? 'space-y-0.5'
                  : 'p-3.5 bg-stone-50 rounded-xl border border-stone-200/80'
              }
            >
              <span className="font-semibold text-stone-800 block mb-1">
                Rekening Pembayaran Resmi:
              </span>
              <div className="space-y-0.5 text-stone-600 text-[11px]">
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
                      ? 'Pembayaran tersedia melalui QRIS.'
                      : 'Hubungi admin untuk informasi rekening transfer.'}
                  </p>
                )}
              </div>
              {!isThermal && qrisAccounts.length > 0 && (
                <div className="mt-2 pt-2 border-t border-stone-200/70 flex items-center gap-2.5">
                  <img
                    src={qrisAccounts[0].qrisImageUrl}
                    alt={`QRIS ${qrisAccounts[0].name}`}
                    className="w-14 h-14 rounded-lg border border-stone-200 bg-white object-contain shrink-0"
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
              <p className="mt-1.5 text-[10px] text-stone-500 italic">
                *Cantumkan nomor invoice ({invoiceNumber}) pada berita transfer.
              </p>
            </div>
          )}

          {template.showTerms && (() => {
            const dynamicTerms = Array.isArray(profile.termsAndConditions)
              ? profile.termsAndConditions.map((t) => String(t || '').trim()).filter(Boolean)
              : [];
            return (
              <div
                className={`${
                  isThermal ? 'text-[9px] leading-snug' : 'text-[11px]'
                } text-stone-500 space-y-1`}
              >
                <p className="font-medium text-stone-700">Ketentuan Layanan:</p>
                {dynamicTerms.length > 0 ? (
                  dynamicTerms.map((term, idx) => (
                    <p key={idx}>
                      {idx + 1}. {term}
                    </p>
                  ))
                ) : (
                  <>
                    <p>1. Jadwal terkunci resmi berdasarkan Booking List terkonfirmasi.</p>
                    <p>2. Pencatatan pembayaran dikelola pada sistem resmi.</p>
                    <p>3. Reschedule diperkenankan maksimal 1x hingga H-14 acara.</p>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      )}

      <DocumentSignatureAndStampBlock template={template} profile={profile} />
    </div>
  );
};

export interface FinancialReportSummaryData {
  periodLabel: string;
  reportTitle: string;
  periodCashIn: number;
  periodCashOut: number;
  periodNetCashflow: number;
  totalCashBankBalance: number;
  totalReceivables: number;
  totalSalesNetto: number;
  transactions: PaymentTransaction[];
  outstandingBookings?: Booking[];
}

export const FinancialReportPaper: React.FC<{
  template: DocumentStyleTemplate;
  profile: MUAProfile;
  report: FinancialReportSummaryData;
}> = ({ template, profile, report }) => {
  const isThermal = template.paperSize === 'thermal80';
  const isA5 = template.paperSize === 'a5';
  const accent = template.accentColor || '#1677FF';
  const fontFamilyCss = getDocumentFontCss(template.fontFamily);
  const reportCode = `LAP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  return (
    <div
      style={{ fontFamily: fontFamilyCss }}
      className={`bg-white text-stone-800 ${
        isThermal
          ? 'p-3.5 text-[10px] leading-snug max-w-[320px] mx-auto'
          : isA5
          ? 'p-5 text-[11px] leading-relaxed'
          : 'p-6 sm:p-8 text-xs leading-relaxed'
      }`}
    >
      <DocumentHeaderBlock
        template={template}
        profile={profile}
        badgeText="LAPORAN KEUANGAN & ARUS KAS"
        docCode={reportCode}
        dateText={formatIndonesianDate(new Date().toISOString().slice(0, 10))}
        metaLines={[{ label: 'Periode', value: report.periodLabel }]}
      />

      {/* KPI Strip */}
      <div
        className={`grid ${
          isThermal ? 'grid-cols-1 gap-1.5 pb-3 mb-3 border-b border-dashed border-stone-300' : 'grid-cols-2 sm:grid-cols-4 gap-3 mb-5'
        }`}
      >
        <div className={isThermal ? 'flex justify-between' : 'p-3 rounded-lg border border-stone-200 bg-stone-50/70'}>
          <span className="text-[10px] uppercase tracking-wider font-semibold text-stone-500 block">
            Kas Masuk
          </span>
          <span className="font-bold tabular-nums text-emerald-700 text-sm">
            {formatRupiah(report.periodCashIn)}
          </span>
        </div>
        <div className={isThermal ? 'flex justify-between' : 'p-3 rounded-lg border border-stone-200 bg-stone-50/70'}>
          <span className="text-[10px] uppercase tracking-wider font-semibold text-stone-500 block">
            Kas Keluar
          </span>
          <span className="font-bold tabular-nums text-rose-700 text-sm">
            {formatRupiah(report.periodCashOut)}
          </span>
        </div>
        <div className={isThermal ? 'flex justify-between' : 'p-3 rounded-lg border border-stone-200 bg-stone-50/70'}>
          <span className="text-[10px] uppercase tracking-wider font-semibold text-stone-500 block">
            Arus Kas Bersih
          </span>
          <span className="font-bold tabular-nums text-stone-900 text-sm">
            {formatRupiah(report.periodNetCashflow)}
          </span>
        </div>
        <div className={isThermal ? 'flex justify-between' : 'p-3 rounded-lg border border-stone-200 bg-stone-50/70'}>
          <span className="text-[10px] uppercase tracking-wider font-semibold text-stone-500 block">
            Saldo Kas &amp; Piutang
          </span>
          <span className="font-bold tabular-nums text-amber-700 text-sm">
            {formatRupiah(report.totalReceivables)}
          </span>
        </div>
      </div>

      {/* Report Title & Table */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
            {report.reportTitle}
          </h3>
          <span className="text-[10px] text-stone-500 tabular-nums">
            {report.transactions.length} transaksi tercatat
          </span>
        </div>

        {isThermal ? (
          <div className="space-y-2 border-t border-dashed border-stone-300 pt-2">
            {report.transactions.slice(0, 15).map((tx) => (
              <div key={tx.id} className="space-y-0.5 pb-1.5 border-b border-dotted border-stone-200">
                <div className="flex justify-between font-semibold text-stone-900">
                  <span className="font-mono">{tx.receiptCode}</span>
                  <span
                    className={`tabular-nums ${
                      tx.direction === 'in' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {tx.direction === 'in' ? '+' : '-'} {formatRupiah(tx.amount)}
                  </span>
                </div>
                <div className="flex justify-between text-[9px] text-stone-500">
                  <span>{formatIndonesianDate(tx.date)}</span>
                  <span>{tx.accountName}</span>
                </div>
                {(tx.clientName || tx.notes) && (
                  <p className="text-[9px] text-stone-600 truncate">
                    {tx.clientName ? `${tx.clientName} (${tx.invoiceCode || '-'})` : tx.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr
                  className="border-y uppercase tracking-wider text-[10px]"
                  style={{
                    backgroundColor: template.preset === 'modern' ? accent : '#F5F5F4',
                    color: template.preset === 'modern' ? '#FFFFFF' : '#57534E',
                    borderColor: accent,
                  }}
                >
                  <th className="py-2 px-2.5 w-8">No</th>
                  <th className="py-2 px-2.5">Kode</th>
                  <th className="py-2 px-2.5">Tanggal</th>
                  <th className="py-2 px-2.5">Akun Kas / Bank</th>
                  <th className="py-2 px-2.5">Keterangan</th>
                  <th className="py-2 px-2.5 text-right">Masuk</th>
                  <th className="py-2 px-2.5 text-right">Keluar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {report.transactions.map((t, idx) => (
                  <tr key={t.id}>
                    <td className="py-2 px-2.5 tabular-nums text-stone-500">{idx + 1}</td>
                    <td className="py-2 px-2.5 font-mono font-semibold text-stone-800">
                      {t.receiptCode}
                    </td>
                    <td className="py-2 px-2.5 tabular-nums whitespace-nowrap">
                      {formatIndonesianDate(t.date)}
                    </td>
                    <td className="py-2 px-2.5">{t.accountName}</td>
                    <td className="py-2 px-2.5">
                      {t.clientName ? `${t.clientName} (${t.invoiceCode || '-'})` : t.notes || '-'}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-emerald-700 whitespace-nowrap">
                      {t.direction === 'in' ? formatRupiah(t.amount) : '-'}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-rose-700 whitespace-nowrap">
                      {t.direction === 'out' ? formatRupiah(t.amount) : '-'}
                    </td>
                  </tr>
                ))}
                {report.transactions.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-stone-400">
                      Tidak ada mutasi transaksi pada periode ini.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 font-bold text-stone-900 bg-stone-50" style={{ borderColor: accent }}>
                  <td colSpan={5} className="py-2.5 px-2.5 text-right uppercase text-[10px] tracking-wider">
                    Total Periode ({report.periodLabel})
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums text-emerald-700 whitespace-nowrap">
                    {formatRupiah(report.periodCashIn)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums text-rose-700 whitespace-nowrap">
                    {formatRupiah(report.periodCashOut)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <DocumentSignatureAndStampBlock template={template} profile={profile} />
    </div>
  );
};
