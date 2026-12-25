import type {
  Booking,
  IntegrationSettings,
  MUAProfile,
  MessageTemplateItem,
  MessageTemplateKey,
  MessageTemplatesMap,
} from '../types/mua';
import { applyTenantTimezoneLabel, getTenantTimezoneAbbr } from './timezone';

export type MessageTemplateCategory = 'orders' | 'overdue' | 'event';

export interface MessageTemplateDefinition {
  key: MessageTemplateKey;
  category: MessageTemplateCategory;
  categoryLabel: string;
  label: string;
  shortLabel: string;
  triggerDescription: string;
  automationSupported: boolean;
  suggestedVariables: string[];
}

export interface TemplateVariableDef {
  token: string;
  label: string;
  example: string;
}

export const TEMPLATE_VARIABLES: TemplateVariableDef[] = [
  { token: '{clientName}', label: 'Nama Client', example: 'Nadia Salsabila' },
  { token: '{soCode}', label: 'Kode SO', example: 'SO-2612-001' },
  { token: '{blCode}', label: 'Kode BL', example: 'BL-2612-001' },
  { token: '{inCode}', label: 'Kode Invoice', example: 'IN-2612-001' },
  { token: '{bookingCode}', label: 'Kode Booking', example: 'AURA-2612-001' },
  { token: '{serviceName}', label: 'Nama Paket', example: 'Bridal Couture + Dekorasi Akad' },
  { token: '{eventDate}', label: 'Tanggal Acara', example: 'Minggu, 20 Desember 2026' },
  { token: '{eventTime}', label: 'Jam Kedatangan', example: '05:30' },
  { token: '{timezone}', label: 'Zona Waktu (WIB/WITA/WIT)', example: 'WITA' },
  { token: '{eventLocation}', label: 'Lokasi Acara', example: 'Jl. Kemang Raya No. 24, Jakarta Selatan' },
  { token: '{totalPrice}', label: 'Total Biaya', example: 'Rp 12.500.000' },
  { token: '{dpPaid}', label: 'Sudah Dibayar', example: 'Rp 4.000.000' },
  { token: '{remainingPayment}', label: 'Sisa Tagihan', example: 'Rp 8.500.000' },
  { token: '{lastPaidAmount}', label: 'Nominal Bayar Terakhir', example: 'Rp 4.000.000' },
  { token: '{overdueDays}', label: 'Hari Terlambat', example: '7' },
  { token: '{atelierName}', label: 'Nama Bisnis / Brand', example: 'Aura Atelier' },
  { token: '{artistName}', label: 'Nama Artist', example: 'Kak Aura' },
  { token: '{whatsappNumber}', label: 'WhatsApp Bisnis', example: '6281234567890' },
  { token: '{orderTrackingLink}', label: 'Link Cek Pesanan', example: 'https://bisnis.id/#pesanan/SO-2612-001' },
  { token: '{tenantName}', label: 'Nama Bisnis / Tenant', example: 'Aura Atelier' },
  { token: '{tenantSlug}', label: 'Kode Bisnis', example: 'aura-atelier' },
  { token: '{domainUrl}', label: 'Domain Utama Bisnis', example: 'https://aura-atelier.aura-atelier.id' },
  { token: '{loginUrl}', label: 'Link Login Dashboard', example: 'https://aura-atelier.aura-atelier.id/auth/login' },
  { token: '{ownerName}', label: 'Nama Owner', example: 'Mk. Nisa' },
  { token: '{ownerEmail}', label: 'Email / Username Owner', example: 'owner@aura-atelier.id' },
  { token: '{ownerPassword}', label: 'Password Sementara', example: 'Aura2026Secure!' },
  { token: '{userName}', label: 'Nama Pengguna / Admin / Client', example: 'Siti Aminah' },
  { token: '{userEmail}', label: 'Email / Username Akun', example: 'admin@bisnis.id' },
  { token: '{userPassword}', label: 'Password Akun Baru', example: 'Admin2026Secure!' },
  { token: '{role}', label: 'Peran Akun', example: 'Admin' },
];

export const MESSAGE_TEMPLATE_DEFINITIONS: MessageTemplateDefinition[] = [
  {
    key: 'order_created',
    category: 'orders',
    categoryLabel: 'Pesanan & Pembayaran',
    label: 'Notifikasi Pesanan Dibuat',
    shortLabel: 'Pesanan Dibuat',
    triggerDescription: 'Dikirim otomatis ke WhatsApp saat pesanan/checkout baru masuk.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{soCode}', '{serviceName}', '{eventDate}', '{totalPrice}', '{remainingPayment}', '{orderTrackingLink}'],
  },
  {
    key: 'order_confirmed',
    category: 'orders',
    categoryLabel: 'Pesanan & Pembayaran',
    label: 'Pesanan Terkonfirmasi',
    shortLabel: 'Terkonfirmasi',
    triggerDescription: 'Dikirim otomatis saat admin mengonfirmasi pesanan ke Booking List (BL) / jadwal resmi.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{blCode}', '{serviceName}', '{eventDate}', '{eventTime}', '{eventLocation}'],
  },
  {
    key: 'payment_received',
    category: 'orders',
    categoryLabel: 'Pesanan & Pembayaran',
    label: 'Pembayaran Diterima',
    shortLabel: 'Pembayaran',
    triggerDescription: 'Dikirim otomatis saat pencatatan DP atau pelunasan berhasil diverifikasi di kas bisnis.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{inCode}', '{lastPaidAmount}', '{dpPaid}', '{remainingPayment}', '{totalPrice}'],
  },
  {
    key: 'overdue_3',
    category: 'overdue',
    categoryLabel: 'Pembayaran Terlambat',
    label: 'Pembayaran Terlambat 3 Hari',
    shortLabel: 'Terlambat 3 Hari',
    triggerDescription: 'Pengingat halus untuk sisa pembayaran yang melewati jatuh tempo selama 3 hari.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{inCode}', '{remainingPayment}', '{overdueDays}', '{eventDate}'],
  },
  {
    key: 'overdue_7',
    category: 'overdue',
    categoryLabel: 'Pembayaran Terlambat',
    label: 'Pembayaran Terlambat 7 Hari',
    shortLabel: 'Terlambat 7 Hari',
    triggerDescription: 'Pengingat lanjutan ketika tagihan belum diselesaikan setelah 7 hari jatuh tempo.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{inCode}', '{remainingPayment}', '{overdueDays}', '{eventDate}'],
  },
  {
    key: 'overdue_14',
    category: 'overdue',
    categoryLabel: 'Pembayaran Terlambat',
    label: 'Pembayaran Terlambat 14 Hari',
    shortLabel: 'Terlambat 14 Hari',
    triggerDescription: 'Konfirmasi prioritas pelunasan agar persiapan tim & perlengkapan tetap berjalan.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{inCode}', '{remainingPayment}', '{overdueDays}', '{whatsappNumber}'],
  },
  {
    key: 'overdue_30',
    category: 'overdue',
    categoryLabel: 'Pembayaran Terlambat',
    label: 'Pembayaran Terlambat 30 Hari',
    shortLabel: 'Terlambat 30 Hari',
    triggerDescription: 'Pemberitahuan evaluasi status slot jadwal untuk tunggakan yang melewati 30 hari.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{inCode}', '{remainingPayment}', '{overdueDays}', '{whatsappNumber}'],
  },
  {
    key: 'reminder_h7',
    category: 'event',
    categoryLabel: 'Pengingat Acara & Ulasan',
    label: 'Pengingat Acara H-7',
    shortLabel: 'H-7 Acara',
    triggerDescription: 'Koordinasi H-7 teknis venue, jam loading dekorasi, rundown, dan konfirmasi alamat.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{serviceName}', '{eventDate}', '{eventTime}', '{eventLocation}', '{remainingPayment}'],
  },
  {
    key: 'follow_up_dp',
    category: 'orders',
    categoryLabel: 'Pesanan & Pembayaran',
    label: 'Follow Up DP (1 x 24 Jam)',
    shortLabel: 'Follow Up DP',
    triggerDescription: 'Pengingat otomatis atau manual bagi pesanan SO baru yang belum membayar DP dalam 24 jam.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{soCode}', '{serviceName}', '{eventDate}', '{totalPrice}', '{orderTrackingLink}'],
  },
  {
    key: 'order_auto_cancelled',
    category: 'orders',
    categoryLabel: 'Pesanan & Pembayaran',
    label: 'Notifikasi Pembatalan Otomatis (3 Hari)',
    shortLabel: 'Auto-Cancel SO',
    triggerDescription: 'Pemberitahuan otomatis ke client saat pesanan SO dibatalkan karena tidak ada tindakan selama 3 hari.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{soCode}', '{serviceName}', '{eventDate}', '{orderTrackingLink}'],
  },
  {
    key: 'reminder_h3',
    category: 'event',
    categoryLabel: 'Pengingat Acara & Ulasan',
    label: 'Pengingat Acara H-3',
    shortLabel: 'H-3 Acara',
    triggerDescription: 'Panduan persiapan kulit (skin prep) & konfirmasi akhir H-3 sebelum Hari-H.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{serviceName}', '{eventDate}', '{eventTime}', '{eventLocation}'],
  },
  {
    key: 'reminder_h1',
    category: 'event',
    categoryLabel: 'Pengingat Acara & Ulasan',
    label: 'Pengingat Acara H-1',
    shortLabel: 'H-1 Malam',
    triggerDescription: 'Pengingat malam sebelum acara beserta ceklis perlengkapan dan jam kedatangan tim.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{serviceName}', '{eventDate}', '{eventTime}', '{eventLocation}', '{whatsappNumber}'],
  },
  {
    key: 'reminder_h0',
    category: 'event',
    categoryLabel: 'Pengingat Acara & Ulasan',
    label: 'Pengingat Hari-H (H-0)',
    shortLabel: 'Hari-H (H-0)',
    triggerDescription: 'Info pagi Hari-H saat tim bersiap atau dalam perjalanan menuju lokasi acara.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{serviceName}', '{eventTime}', '{eventLocation}', '{atelierName}'],
  },
  {
    key: 'event_completed_review',
    category: 'event',
    categoryLabel: 'Pengingat Acara & Ulasan',
    label: 'Acara Selesai & Tindak Lanjut Ulasan',
    shortLabel: 'Selesai & Ulasan',
    triggerDescription: 'Ucapan terima kasih pasca-acara dan ajakan membagikan ulasan pengalaman bersama kami.',
    automationSupported: true,
    suggestedVariables: ['{clientName}', '{serviceName}', '{atelierName}', '{artistName}', '{orderTrackingLink}'],
  },
  {
    key: 'tenant_created_credential',
    category: 'orders',
    categoryLabel: 'Pesanan & Pembayaran',
    label: 'Notifikasi Kredensial & Akses Tenant Baru',
    shortLabel: 'Kredensial Tenant',
    triggerDescription: 'Dikirim kepada Owner saat tenant/bisnis baru dan akun Owner berhasil dibuat.',
    automationSupported: false,
    suggestedVariables: ['{tenantName}', '{domainUrl}', '{loginUrl}', '{ownerName}', '{ownerEmail}', '{ownerPassword}'],
  },
  {
    key: 'user_created_credential',
    category: 'orders',
    categoryLabel: 'Pesanan & Pembayaran',
    label: 'Notifikasi Kredensial Akun Admin & Client Baru',
    shortLabel: 'Kredensial Akun Staff',
    triggerDescription: 'Dikirim saat akun Admin atau Client baru berhasil ditambahkan.',
    automationSupported: false,
    suggestedVariables: ['{userName}', '{role}', '{loginUrl}', '{userEmail}', '{userPassword}', '{atelierName}'],
  },
];

export const DEFAULT_MESSAGE_TEMPLATES: MessageTemplatesMap = {
  user_created_credential: {
    enabled: true,
    content: `Halo Kak *{userName}*, 👋

Selamat! Akun *{role}* Anda pada *{atelierName}* telah berhasil dibuat dan siap digunakan.

🌐 *INFORMASI AKSES DASHBOARD*
• Nama Bisnis: *{atelierName}*
• Login URL: *{loginUrl}*

🔐 *KREDENSIAL AKUN {role}*
• Nama: *{userName}*
• Peran: *{role}*
• Email / Username: *{userEmail}*
• Password Sementara: *{userPassword}*

📋 *CATATAN PENTING:*
1. Simpan informasi login di atas dengan aman.
2. Segera ganti password melalui menu *Profil Akun & Keamanan* setelah pertama kali masuk.

Terima kasih! 🚀`,
  },
  tenant_created_credential: {
    enabled: true,
    content: `Halo Kak *{ownerName}*, 👋

Selamat! Akun bisnis Anda di platform *Media Creative Digital* telah berhasil diaktivasi dan siap digunakan.

Berikut adalah informasi akses resmi untuk pengelolaan bisnis *{tenantName}*:

🌐 *INFORMASI AKSES BISNIS*
• Nama Bisnis: *{tenantName}*
• Domain Bisnis: *{domainUrl}*
• Domain Login: *{loginUrl}*

🔐 *KREDENSIAL AKUN OWNER*
• Peran: *Owner Bisnis*
• Username / Email: *{ownerEmail}*
• Password Sementara: *{ownerPassword}*

📋 *CATATAN PENTING:*
1. Simpan informasi login di atas dengan aman.
2. Anda disarankan segera mengganti password melalui menu *Profil Akun & Keamanan* setelah pertama kali masuk.
3. Gunakan dashboard untuk mengatur profil, katalog paket, portofolio, serta memantau pesanan dan langganan.

Jika ada pertanyaan atau kendala teknis, silakan hubungi tim support kami. Terima kasih! 🚀

Hormat kami,
*MEDIA CREATIVE DIGITAL*`,
  },
  order_created: {
    enabled: true,
    content: `*NOTIFIKASI PESANAN DIBUAT* ✨
_{atelierName} by {artistName}_

Halo Kak *{clientName}*, terima kasih telah melakukan pemesanan layanan kami!

📋 *Nomor Pesanan (SO)*: #{soCode}
💄 *Paket Layanan*: {serviceName}
📅 *Tanggal Acara*: {eventDate} (Mulai {eventTime} WIB)
📍 *Lokasi Acara*: {eventLocation}

💰 *Ringkasan Biaya*:
- Total Biaya: {totalPrice}
- DP Tercatat: {dpPaid}
- Sisa Tagihan: {remainingPayment}

Pantau status pesanan Kakak kapan saja di:
{orderTrackingLink}

Tim kami akan segera melakukan verifikasi jadwal dan menghubungi Kakak kembali. Terima kasih! 💖`,
  },
  order_confirmed: {
    enabled: true,
    content: `*PESANAN TERKONFIRMASI & JADWAL TERKUNCI* ✅
_{atelierName} by {artistName}_

Halo Kak *{clientName}*, kabar gembira! Pesanan Kakak telah resmi terkonfirmasi dan masuk ke jadwal tim kami.

🗓️ *Nomor Booking List (BL)*: #{blCode}
✨ *Paket Layanan*: {serviceName}
📅 *Tanggal Acara*: {eventDate}
⏰ *Jam Kedatangan Tim*: {eventTime} WIB
📍 *Alamat Venue*: {eventLocation}

Sisa pelunasan sebesar *{remainingPayment}* dapat diselesaikan selambat-lambatnya H-3 sebelum acara.
Cek detail & rundown di: {orderTrackingLink}

Sampai jumpa di hari bahagia Kakak! 🌸`,
  },
  payment_received: {
    enabled: true,
    content: `*KONFIRMASI PEMBAYARAN DITERIMA* 💳
_{atelierName}_

Halo Kak *{clientName}*, pembayaran Kakak telah kami terima dan tercatat dengan baik di sistem kami.

🧾 *Referensi Invoice*: #{inCode}
✨ *Layanan*: {serviceName}
💵 *Pembayaran Diterima*: {lastPaidAmount}
✅ *Total Sudah Dibayar*: {dpPaid}
📌 *Sisa Tagihan*: {remainingPayment} (dari total {totalPrice})

Detail kwitansi & status pesanan dapat dilihat melalui:
{orderTrackingLink}

Terima kasih atas kepercayaannya kepada *{atelierName}*! ✨`,
  },
  follow_up_dp: {
    enabled: true,
    content: `*PENGINGAT PEMBAYARAN DP* ⏳
_{atelierName}_

Halo Kak *{clientName}*, kami ingin mengingatkan bahwa pesanan *SO #{soCode}* untuk layanan *{serviceName}* pada tanggal *{eventDate}* belum disertai pembayaran DP.

Agar jadwal dan slot waktu Kakak terkonfirmasi dan aman, silakan lakukan transfer DP melalui halaman Cek Pesanan kami:
{orderTrackingLink}

Jika ada kendala saat pembayaran, silakan balas pesan ini. Terima kasih! 🙏`,
  },
  order_auto_cancelled: {
    enabled: true,
    content: `*PEMBERITAHUAN PEMBATALAN PESANAN* ⚠️
_{atelierName}_

Halo Kak *{clientName}*, mohon maaf pesanan *SO #{soCode}* untuk layanan *{serviceName}* pada tanggal *{eventDate}* telah **dibatalkan secara otomatis oleh sistem** karena melewati batas waktu konfirmasi & pembayaran selama 3 hari tanpa tindakan.

Jika Kakak masih berminat menggunakan layanan kami, silakan membuat pesanan baru kapan saja melalui website kami. Terima kasih atas pengertiannya! 🌸`,
  },
  overdue_3: {
    enabled: true,
    content: `Halo Kak *{clientName}* 😊
Ini pengingat halus dari *{atelierName}* mengenai jadwal pembayaran untuk pesanan #{inCode} ({serviceName}).

Saat ini terdapat sisa tagihan sebesar *{remainingPayment}* yang telah melewati batas waktu pembayaran *{overdueDays} hari*.

Mohon konfirmasinya apabila pembayaran sudah dilakukan atau beri tahu kami jika membutuhkan penyesuaian jadwal transfer. Terima kasih banyak Kak! 🙏`,
  },
  overdue_7: {
    enabled: true,
    content: `Halo Kak *{clientName}*, salam hangat dari *{atelierName}*. 🌸

Kami ingin mengingatkan kembali terkait tagihan pesanan #{inCode} (*{serviceName}*) untuk acara tanggal {eventDate}.

📌 *Sisa Pembayaran*: {remainingPayment}
⏳ *Status*: Terlambat {overdueDays} hari dari jatuh tempo

Agar seluruh persiapan tim, alat, dan kebutuhan acara Kakak tetap aman terjadwal, mohon kesediaannya untuk menyelesaikan pembayaran atau membalas pesan ini ya Kak. Hubungi kami di wa.me/{whatsappNumber} jika ada kendala.`,
  },
  overdue_14: {
    enabled: true,
    content: `*PENGINGAT PRIORITAS PEMBAYARAN* ⏰
_{atelierName}_

Halo Kak *{clientName}*, kami menginformasikan bahwa sisa tagihan sebesar *{remainingPayment}* untuk pesanan #{inCode} ({serviceName}) telah melewati jatuh tempo *{overdueDays} hari*.

Mohon segera melakukan konfirmasi pembayaran agar alokasi tim dan jadwal acara pada *{eventDate}* tetap kami prioritaskan tanpa kendala.

Balas pesan ini atau kirim bukti transfer melalui WhatsApp {whatsappNumber}. Terima kasih atas kerja samanya Kak.`,
  },
  overdue_30: {
    enabled: true,
    content: `*PEMBERITAHUAN EVALUASI SLOT JADWAL* ⚠️
_{atelierName}_

Halo Kak *{clientName}*, tagihan untuk pesanan #{inCode} (*{serviceName}*) sebesar *{remainingPayment}* saat ini telah melewati jatuh tempo *{overdueDays} hari*.

Sesuai ketentuan layanan, mohon konfirmasi penyelesaian atau kepastian jadwal selambat-lambatnya 2x24 jam agar slot tanggal *{eventDate}* tidak dialihkan secara otomatis.

Silakan hubungi admin kami di wa.me/{whatsappNumber} untuk koordinasi lebih lanjut. Terima kasih.`,
  },
  reminder_h7: {
    enabled: true,
    content: `Halo Kak *{clientName}*! ✨
Tak terasa acara *{serviceName}* tinggal *7 hari lagi* ({eventDate}).

Berikut poin koordinasi H-7 dari *{atelierName}*:
1. Pastikan alamat lengkap venue ({eventLocation}) & kontak PIC lapangan sudah sesuai.
2. Cek jadwal kedatangan tim pukul *{eventTime} WIB* dan ketersediaan akses loading / ruang rias.
3. Sisa pelunasan tercatat: *{remainingPayment}* (mohon diselesaikan maksimal H-3 ya Kak).

Jika ada perubahan rundown atau referensi tambahan, kabari kami kapan saja ya Kak! 💖`,
  },
  reminder_h3: {
    enabled: true,
    content: `Halo Kak *{clientName}* yang cantik! ✨

Ini pengingat hangat dari {atelierName} ({artistName}). Acara {serviceName} Kakak tinggal 3 hari lagi lho ({eventDate}).

📌 *Tips Skin Prep H-3*:
1. Minum air putih minimal 2 liter/hari agar kulit lembab bercahaya.
2. Hindari facial ekstraksi komedo & perawatan peeling keras.
3. Gunakan hydrating mask & tidur cukup agar mata segar.

Tim kami siap hadir di {eventLocation} pukul {eventTime} WIB. Kabari kami jika ada arahan lokasi tambahan ya Kak! 💖`,
  },
  reminder_h1: {
    enabled: true,
    content: `Selamat malam Kak *{clientName}*! 🌸

Besok adalah hari istimewa Kakak ({serviceName}). Tim {atelierName} akan tiba sesuai jadwal pukul {eventTime} WIB di {eventLocation}.

📌 *Ceklis Malam Ini*:
- Bersihkan wajah dengan gentle cleanser sebelum tidur.
- Kenakan baju berkancing depan saat dirias agar tidak merusak tatanan hijab/rambut.
- Istirahat yang nyenyak dan nikmati momen bahagia besok!

Sampai jumpa besok pagi Kak! Kontak darurat: wa.me/{whatsappNumber}`,
  },
  reminder_h0: {
    enabled: true,
    content: `Semangat pagi Kak *{clientName}*! ☀️

Tim {atelierName} sedang bersiap / dalam perjalanan menuju lokasi Kakak di {eventLocation} untuk sesi {serviceName} pukul {eventTime} WIB.

Mohon pastikan ruangan persiapan memiliki pencahayaan baik dan stopkontak listrik siap digunakan. Let's make you shine today! ✨`,
  },
  event_completed_review: {
    enabled: true,
    content: `Halo Kak *{clientName}*! 💖

Terima kasih banyak telah mempercayakan hari bahagia Kakak ({serviceName}) kepada *{atelierName}* bersama {artistName}. Semoga seluruh rangkaian acara berjalan lancar dan penuh kesan indah!

Jika berkenan, kami sangat berterima kasih apabila Kakak bersedia meluangkan waktu sejenak untuk membagikan cerita & ulasan pengalaman Kakak melalui halaman kami:
{orderTrackingLink}

Sampai bertemu di momen spesial berikutnya Kak! 🌸✨`,
  },
};

function safeFormatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function safeFormatIndonesianDate(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function mergeMessageTemplates(
  settings?: Partial<IntegrationSettings> | null
): MessageTemplatesMap {
  const customMap = settings?.messageTemplates || {};
  const merged = {} as MessageTemplatesMap;

  for (const def of MESSAGE_TEMPLATE_DEFINITIONS) {
    const key = def.key;
    const saved = customMap[key];
    let fallbackContent = DEFAULT_MESSAGE_TEMPLATES[key].content;
    let fallbackEnabled = DEFAULT_MESSAGE_TEMPLATES[key].enabled;

    if (key === 'order_created' && settings?.autoSendConfirmation !== undefined) {
      fallbackEnabled = Boolean(settings.autoSendConfirmation);
    } else if (key === 'reminder_h3') {
      if (settings?.reminderH3Template?.trim()) {
        fallbackContent = settings.reminderH3Template;
      }
      if (settings?.autoSendReminderH3 !== undefined) {
        fallbackEnabled = Boolean(settings.autoSendReminderH3);
      }
    } else if (key === 'reminder_h1') {
      if (settings?.reminderH1Template?.trim()) {
        fallbackContent = settings.reminderH1Template;
      }
      if (settings?.autoSendReminderH1 !== undefined) {
        fallbackEnabled = Boolean(settings.autoSendReminderH1);
      }
    } else if (key === 'reminder_h0' && settings?.reminderH0Template?.trim()) {
      fallbackContent = settings.reminderH0Template;
    }

    merged[key] = {
      enabled: saved?.enabled !== undefined ? Boolean(saved.enabled) : fallbackEnabled,
      content:
        saved?.content !== undefined && saved.content.trim().length > 0
          ? saved.content
          : fallbackContent,
    };
  }

  return merged;
}

export function computeDaysUntilEvent(eventDate: string, referenceDate?: Date): number | null {
  if (!eventDate) return null;
  const target = new Date(`${eventDate.slice(0, 10)}T00:00:00`);
  if (isNaN(target.getTime())) return null;
  const now = referenceDate ? new Date(referenceDate) : new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeBookingOverdueDays(
  booking: Pick<Booking, 'eventDate' | 'totalPrice' | 'dpPaid' | 'inCreatedAt' | 'createdAt' | 'status'>,
  referenceDate?: Date
): number {
  if (booking.status === 'cancelled') return 0;
  const remaining = Math.max(0, Number(booking.totalPrice || 0) - Number(booking.dpPaid || 0));
  if (remaining <= 0) return 0;

  const now = referenceDate ? new Date(referenceDate) : new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Payment due date: either H-3 before event date, or 3 days after invoice creation if earlier
  let dueDate: Date | null = null;
  if (booking.eventDate) {
    const ev = new Date(`${booking.eventDate.slice(0, 10)}T00:00:00`);
    if (!isNaN(ev.getTime())) {
      dueDate = new Date(ev);
      dueDate.setDate(dueDate.getDate() - 3);
    }
  }
  if (!dueDate && (booking.inCreatedAt || booking.createdAt)) {
    const base = new Date(booking.inCreatedAt || booking.createdAt);
    if (!isNaN(base.getTime())) {
      dueDate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 3);
    }
  }

  if (!dueDate) return 0;
  const diff = Math.floor((todayMidnight.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

export const SAMPLE_PREVIEW_BOOKING: Booking = {
  id: 'sample-preview',
  bookingCode: 'AURA-2612-001',
  clientCode: 'CL-001',
  soCode: 'SO-2612-001',
  blCode: 'BL-2612-001',
  inCode: 'IN-2612-001',
  clientName: 'Nadia Salsabila',
  clientPhone: '6281234567890',
  serviceId: 'sample-pkg',
  serviceName: 'Bridal Couture + Dekorasi Akad Intimate',
  eventDate: '2026-12-20',
  eventTime: '05:30',
  eventLocation: 'Jl. Kemang Raya No. 24, Jakarta Selatan',
  guestCount: 2,
  totalPrice: 12500000,
  dpPaid: 4000000,
  status: 'confirmed',
  createdAt: '2026-12-01T08:00:00.000Z',
  reminderStatus: {},
};

export function renderMessageTemplate(
  templateText: string,
  booking: Partial<Booking>,
  profile: Partial<MUAProfile>,
  extra?: {
    lastPaidAmount?: number;
    overdueDays?: number;
    appUrl?: string;
    tenantName?: string;
    tenantSlug?: string;
    domainUrl?: string;
    loginUrl?: string;
    ownerName?: string;
    ownerEmail?: string;
    ownerPassword?: string;
    userName?: string;
    userEmail?: string;
    username?: string;
    userPassword?: string;
    role?: string;
  }
): string {
  const total = Number(booking.totalPrice || 0);
  const dpPaid = Number(booking.dpPaid || 0);
  const remaining = Math.max(0, total - dpPaid);
  const soCode = booking.soCode || booking.bookingCode || 'SO-001';
  const blCode = booking.blCode || booking.bookingCode || 'BL-001';
  const inCode = booking.inCode || booking.blCode || booking.soCode || booking.bookingCode || 'IN-001';
  const bookingCode = booking.bookingCode || soCode;
  const formattedDate = safeFormatIndonesianDate(booking.eventDate || '');
  const computedOverdue =
    extra?.overdueDays !== undefined
      ? extra.overdueDays
      : booking.eventDate
      ? computeBookingOverdueDays({
          eventDate: booking.eventDate,
          totalPrice: total,
          dpPaid,
          inCreatedAt: booking.inCreatedAt,
          createdAt: booking.createdAt || '',
          status: booking.status || 'confirmed',
        })
      : 0;
  const overdueDays = computedOverdue > 0 ? computedOverdue : 3;
  const lastPaid = extra?.lastPaidAmount !== undefined ? extra.lastPaidAmount : dpPaid;

  const baseUrl =
    extra?.appUrl?.replace(/\/$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const trackingCode = encodeURIComponent(soCode || bookingCode);
  const orderTrackingLink = baseUrl
    ? `${baseUrl}/#pesanan/${trackingCode}`
    : `#pesanan/${trackingCode}`;

  const defaultDomain = baseUrl || 'https://bisnis.id';
  const defaultLogin = baseUrl ? `${baseUrl}/auth/login` : 'https://bisnis.id/auth/login';

  const replacements: Record<string, string> = {
    '{clientName}': booking.clientName || 'Kak Client',
    '{soCode}': soCode,
    '{blCode}': blCode,
    '{inCode}': inCode,
    '{bookingCode}': bookingCode,
    '{serviceName}': booking.serviceName || 'Paket Layanan',
    '{eventDate}': formattedDate,
    '{eventTime}': booking.eventTime || '06:00',
    '{timezone}': getTenantTimezoneAbbr(profile),
    '{eventLocation}': booking.eventLocation || 'Lokasi Acara',
    '{totalPrice}': safeFormatRupiah(total),
    '{dpPaid}': safeFormatRupiah(dpPaid),
    '{remainingPayment}': safeFormatRupiah(remaining),
    '{lastPaidAmount}': safeFormatRupiah(lastPaid),
    '{overdueDays}': String(overdueDays),
    '{atelierName}': profile.atelierName || 'Aura Atelier',
    '{artistName}': profile.artistName || 'Tim Pelaksana',
    '{whatsappNumber}': profile.whatsappNumber || '6281234567890',
    '{orderTrackingLink}': orderTrackingLink,
    '{tenantName}': extra?.tenantName || profile.atelierName || 'Mitra Bisnis',
    '{tenantSlug}': extra?.tenantSlug || 'bisnis',
    '{domainUrl}': extra?.domainUrl || defaultDomain,
    '{loginUrl}': extra?.loginUrl || defaultLogin,
    '{ownerName}': extra?.ownerName || 'Owner Bisnis',
    '{ownerEmail}': extra?.ownerEmail || 'owner@bisnis.id',
    '{ownerPassword}': extra?.ownerPassword || '********',
    '{userName}': extra?.userName || booking.clientName || 'Pengguna Baru',
    '{userEmail}': extra?.userEmail || extra?.username || 'user@bisnis.id',
    '{username}': extra?.username || 'user',
    '{userPassword}': extra?.userPassword || '********',
    '{role}': extra?.role || 'Admin',
  };

  let output = templateText || '';
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return applyTenantTimezoneLabel(output, profile);
}

export function getEffectiveTemplateForBooking(
  key: MessageTemplateKey,
  settings: Partial<IntegrationSettings> | null | undefined,
  booking: Partial<Booking>,
  profile: Partial<MUAProfile>,
  extra?: {
    lastPaidAmount?: number;
    overdueDays?: number;
    appUrl?: string;
  }
): { enabled: boolean; content: string; rendered: string } {
  const map = mergeMessageTemplates(settings);
  const item = map[key] || DEFAULT_MESSAGE_TEMPLATES[key];
  const defaultOverdue =
    key === 'overdue_3'
      ? 3
      : key === 'overdue_7'
      ? 7
      : key === 'overdue_14'
      ? 14
      : key === 'overdue_30'
      ? 30
      : undefined;

  return {
    enabled: item.enabled,
    content: item.content,
    rendered: renderMessageTemplate(item.content, booking, profile, {
      ...extra,
      overdueDays:
        extra?.overdueDays !== undefined
          ? extra.overdueDays
          : defaultOverdue !== undefined
          ? defaultOverdue
          : undefined,
    }),
  };
}
