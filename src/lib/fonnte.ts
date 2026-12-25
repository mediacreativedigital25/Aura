import { Booking, IntegrationSettings, MessageTemplateKey, MUAProfile } from '../types/mua';
import {
  getBookingCategoryBreakdown,
  getBookingCategoryLabel,
  resolveBookingCategory,
} from './bookingCategories';
import {
  getEffectiveTemplateForBooking,
  renderMessageTemplate,
} from './messageTemplates';
import { buildAuthHeaders } from './authSession';
import { getTenantTimezoneAbbr } from './timezone';

/**
 * Standardize Indonesian phone numbers to 628xxx format
 */
export function normalizeIndonesianPhone(phone: string): string {
  if (!phone) return '';
  let cleaned = phone.replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1);
  } else if (cleaned.startsWith('8')) {
    cleaned = '62' + cleaned;
  }
  return cleaned;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatIndonesianDate(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function generateBookingConfirmationMessage(
  booking: Booking,
  profile: MUAProfile
): string {
  const formattedDate = formatIndonesianDate(booking.eventDate);
  const remainingPayment = Math.max(0, booking.totalPrice - booking.dpPaid);
  const category = resolveBookingCategory(booking);
  const categoryLabel = getBookingCategoryLabel(category);
  const breakdown = getBookingCategoryBreakdown(booking);
  const extraMakeupCount = breakdown.extraMakeupCount;
  const tzLabel = getTenantTimezoneAbbr(profile);

  const decorLines =
    category === 'decor' || category === 'both'
      ? [
          booking.decorEventType
            ? `🎪 *Jenis Acara Dekorasi*: ${booking.decorEventType}`
            : null,
          booking.decorWidthMeters
            ? `📏 *Lebar Area Dekorasi Pelaminan*: ${booking.decorWidthMeters} meter`
            : null,
          booking.decorColorTheme
            ? `🎨 *Tema Warna Dekorasi*: ${booking.decorColorTheme}`
            : null,
          booking.decorLoadingTime
            ? `🚚 *Jadwal Loading Barang*: ${booking.decorLoadingTime}`
            : null,
          booking.decorPackageName
            ? `✨ *Paket Dekorasi*: ${booking.decorPackageName}`
            : null,
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const muaTechLines =
    category === 'makeup' || category === 'both'
      ? [
          booking.readyTime ? `🪞 *Target Jam Ready MUA*: ${booking.readyTime} ${tzLabel}` : null,
          booking.hairOrHijabStyle
            ? `🧕 *Gaya Rambut / Hijab*: ${booking.hairOrHijabStyle}`
            : null,
          booking.skinNotes ? `💧 *Catatan Kondisi Kulit*: ${booking.skinNotes}` : null,
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const priceBreakdownLines =
    category === 'both'
      ? `- Biaya Layanan Dekorasi: ${formatRupiah(breakdown.decorAmount)}\n- Biaya Layanan Tata Rias: ${formatRupiah(breakdown.makeupAmount)}\n`
      : '';

  const paymentMethodLabel =
    booking.paymentMethod === 'virtual_account'
      ? 'Virtual Account'
      : booking.paymentMethod === 'qris'
      ? 'QRIS'
      : 'Transfer Bank';

  return `*FORMULIR RESERVASI DEKORASI & TATA RIAS* ✨
_${profile.atelierName} by ${profile.artistName}_
--------------------------------------------
Halo Kak *${booking.clientName}*, terima kasih telah mempercayakan momen istimewa Anda kepada kami!

Berikut adalah rincian lengkap pesanan reservasi Anda:
📋 *Nomor Pesanan Penjualan (SO)*: #${booking.soCode || booking.bookingCode}
🏷️ *Kategori Layanan*: ${categoryLabel}
💄 *Paket Layanan*: ${booking.serviceName}
${decorLines ? `${decorLines}\n` : ''}${muaTechLines ? `${muaTechLines}\n` : ''}👤 *Nama Pemesan*: ${booking.clientName}
${booking.partnerName ? `💑 *Nama Pasangan / PJ*: ${booking.partnerName}\n` : ''}${booking.parentsName ? `👨‍👩‍👧 *Nama Orang Tua / Wali*: ${booking.parentsName}\n` : ''}📍 *Alamat Lengkap Lokasi Acara*: ${booking.eventLocation}
${booking.eventLocationMapsUrl ? `🗺️ *Link Google Maps*: ${booking.eventLocationMapsUrl}\n` : ''}📅 *Hari dan Tanggal Acara*: ${formattedDate}
${booking.akadTime ? `🕌 *Waktu Akad Nikah / Pemberkatan*: ${booking.akadTime} ${tzLabel}\n` : ''}⏰ *Waktu Mulai Persiapan / Setup*: ${booking.eventTime} ${tzLabel}
👥 *Layanan Rias Tambahan*: ${extraMakeupCount} orang
📱 *Nomor Telepon / WhatsApp*: +${booking.clientPhone}
${booking.socialMediaHandle ? `📲 *Akun Media Sosial*: ${booking.socialMediaHandle}\n` : ''}
💰 *Rincian Biaya Reservasi (${paymentMethodLabel})*:
${priceBreakdownLines}- Total Biaya Reservasi: ${formatRupiah(booking.totalPrice)}
- Uang Muka (Down Payment) Tercatat: ${formatRupiah(booking.dpPaid)}
- Sisa Pelunasan: ${formatRupiah(remainingPayment)} (Selambat-lambatnya H-3 Sebelum Acara)

${booking.notes ? `📝 *Catatan Khusus*: "${booking.notes}"\n` : ''}
📌 *Langkah Selanjutnya*:
Jadwal telah terkunci di kalender kami. Tim kami akan mengirimkan pengingat jadwal dan persiapan acara selambat-lambatnya pada H-3 sebelum acara.

Ada pertanyaan atau perubahan alamat? Langsung balas pesan ini atau hubungi tim kami di WhatsApp: https://wa.me/${profile.whatsappNumber}

Salam hangat,
*${profile.artistName}*
${profile.atelierName}`;
}

export function generateTemplateMessage(
  key: MessageTemplateKey,
  booking: Booking,
  profile: MUAProfile,
  settings?: Partial<IntegrationSettings> | null,
  extra?: { lastPaidAmount?: number; overdueDays?: number; appUrl?: string }
): string {
  return getEffectiveTemplateForBooking(key, settings, booking, profile, extra).rendered;
}

export function generateReminderMessage(
  booking: Booking,
  profile: MUAProfile,
  type: 'H-3' | 'H-1' | 'H-0',
  customTemplate?: string
): string {
  if (customTemplate && customTemplate.trim()) {
    return renderMessageTemplate(customTemplate, booking, profile);
  }
  const key: MessageTemplateKey =
    type === 'H-3' ? 'reminder_h3' : type === 'H-1' ? 'reminder_h1' : 'reminder_h0';
  return getEffectiveTemplateForBooking(key, undefined, booking, profile).rendered;
}

export function createDirectWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizeIndonesianPhone(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export interface FonnteSendResponse {
  status: boolean;
  message?: string;
  detail?: string;
  id?: string[];
}

/**
 * Send WhatsApp message via authenticated server-side Fonnte proxy
 */
export async function sendFonnteMessage(
  authToken: string | null | undefined,
  targetPhone: string,
  message: string
): Promise<FonnteSendResponse> {
  if (!authToken) {
    return {
      status: false,
      message: 'Sesi admin diperlukan untuk mengirim pesan WhatsApp otomatis.',
    };
  }

  try {
    const res = await fetch('/api/fonnte/send', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
      body: JSON.stringify({
        targetPhone: normalizeIndonesianPhone(targetPhone),
        message,
      }),
    });
    const data = await res.json();
    return {
      status: Boolean(data?.status),
      message: data?.message || data?.error || 'Gagal mengirim pesan WhatsApp otomatis.',
      id: data?.id,
    };
  } catch (err: unknown) {
    return {
      status: false,
      message:
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke layanan WhatsApp otomatis.',
    };
  }
}

/**
 * Test Fonnte WhatsApp connection via authenticated server-side proxy
 */
export async function testFonnteConnection(
  authToken?: string | null
): Promise<{ status: boolean; message: string; device?: string }> {
  if (!authToken) {
    return {
      status: false,
      message: 'Login Super Admin / Owner diperlukan untuk menguji koneksi WhatsApp.',
    };
  }

  try {
    const res = await fetch('/api/fonnte/test', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
    });
    const data = await res.json();
    return {
      status: Boolean(data?.status),
      message: data?.message || data?.error || 'Pengujian koneksi WhatsApp selesai.',
      device: data?.device,
    };
  } catch {
    return {
      status: false,
      message: 'Gagal terhubung untuk menguji koneksi WhatsApp.',
    };
  }
}
