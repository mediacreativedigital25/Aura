// Cloudflare Pages Functions catch-all handler for /api/*
// Berjalan di Cloudflare Edge Runtime menggunakan Web Crypto API, Supabase PostgREST, dan Cloudflare R2.

interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
}

interface R2BucketBinding {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
  list(options?: { limit?: number }): Promise<{ objects: unknown[] }>;
}

interface PagesEnv {
  AUTH_SECRET?: string;
  APP_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  FONNTE_API_TOKEN?: string;
  R2_ACCOUNT_ID?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_DOMAIN?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET?: R2BucketBinding;
  SUPER_ADMIN_EMAIL?: string;
  SUPER_ADMIN_PASSWORD?: string;
}

interface EventContextLike {
  request: Request;
  env: PagesEnv;
  params: { path?: string[] | string };
  waitUntil(promise: Promise<unknown>): void;
}

type UserRole = 'Super Admin' | 'Owner' | 'Admin' | 'Client';

interface StoredUser {
  id: string;
  tenant_id?: string;
  username: string;
  email: string;
  name: string;
  role: UserRole;
  avatar?: string | null;
  whatsapp?: string | null;
  password_hash: string;
  created_at: string;
}

interface TokenPayload {
  sub: string;
  tenantId?: string;
  role: UserRole;
  iat: number;
  exp: number;
}

interface TenantServerRecord {
  id: string;
  tenantCode?: string;
  slug: string;
  name: string;
  domains: string[];
  primaryDomain?: string;
  status: 'active' | 'suspended';
  plan: string;
  ownerEmail?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

const DEFAULT_TENANT_RECORD: TenantServerRecord = {
  id: 'default',
  tenantCode: '01',
  slug: 'default',
  name: 'Aura Atelier Makeup',
  domains: [],
  status: 'active',
  plan: 'enterprise',
  createdAt: new Date(0).toISOString(),
};

type MessageTemplateKey =
  | 'order_created'
  | 'order_confirmed'
  | 'payment_received'
  | 'overdue_3'
  | 'overdue_7'
  | 'overdue_14'
  | 'overdue_30'
  | 'reminder_h7'
  | 'reminder_h3'
  | 'reminder_h1'
  | 'reminder_h0'
  | 'event_completed_review';

type MessageTemplatesMap = Record<MessageTemplateKey, { enabled: boolean; content: string }>;

interface EdgeChangelogItem {
  type: 'added' | 'improved' | 'fixed';
  text: string;
}

interface EdgeChangelogEntry {
  id: string;
  version: string;
  releaseDate: string;
  title: string;
  summary: string;
  category: string;
  author?: string;
  items: EdgeChangelogItem[];
}

interface IntegrationRuntimeConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseSyncEnabled: boolean;
  r2AccountId: string;
  r2BucketName: string;
  r2PublicDomain: string;
  autoSendConfirmation: boolean;
  autoSendReminderH3: boolean;
  autoSendReminderH1: boolean;
  messageTemplates: MessageTemplatesMap;
  changelogs: EdgeChangelogEntry[];
  hasTenantFonnteToken: boolean;
  tenantFonnteTokenMasked: string;
  hasProviderFonnteToken: boolean;
  fonnteTokenSource: 'tenant' | 'provider' | 'none';
}

function sanitizeTenantId(raw: unknown): string {
  const cleaned = String(raw || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return cleaned || 'default';
}

function normalizeDomainHost(raw: string): string {
  let cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/^https?:\/\//i, '');
  cleaned = cleaned.split('/')[0] || '';
  cleaned = cleaned.replace(/:\d+$/, '').trim();
  if (!/^[a-z0-9.-]{3,253}$/.test(cleaned) || !cleaned.includes('.')) {
    return '';
  }
  return cleaned;
}

function normalizeDomainsList(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[\n,;]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of arr) {
    const host = normalizeDomainHost(String(entry || ''));
    if (host && !seen.has(host)) {
      seen.add(host);
      out.push(host);
    }
  }
  return out;
}

function maskSecretToken(token: string): string {
  const clean = token.trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••••';
  return `••••••${clean.slice(-4)}`;
}

function sanitizeEdgeDisplayUrl(
  rawUrl: unknown,
  options?: { allowPdfDataUrl?: boolean }
): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  if (
    (/^\/api\/media\/r2\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed) ||
      /^\/api\/media\/r2\/tenants\/[a-z0-9_-]+\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed)) &&
    !trimmed.includes('..')
  ) {
    return trimmed;
  }
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (
    options?.allowPdfDataUrl &&
    /^data:application\/pdf;base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function sanitizeEdgeChangelogs(raw: unknown): EdgeChangelogEntry[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const validItemTypes = new Set(['added', 'improved', 'fixed']);
  const result: EdgeChangelogEntry[] = [];
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const version = String(e.version || '').trim().slice(0, 24);
    const title = String(e.title || '').trim().slice(0, 160);
    if (!version || !title) continue;
    const rawItems = Array.isArray(e.items) ? e.items : [];
    const items: EdgeChangelogItem[] = rawItems
      .slice(0, 30)
      .map((it) => {
        if (!it || typeof it !== 'object') return null;
        const obj = it as Record<string, unknown>;
        const text = String(obj.text || '').trim().slice(0, 500);
        if (!text) return null;
        const t = String(obj.type || 'added');
        return {
          type: (validItemTypes.has(t) ? t : 'added') as EdgeChangelogItem['type'],
          text,
        };
      })
      .filter((x): x is EdgeChangelogItem => Boolean(x));
    result.push({
      id: String(e.id || `chg-${Date.now()}-${result.length}`).trim().slice(0, 80),
      version,
      releaseDate: String(e.releaseDate || '').trim().slice(0, 20),
      title,
      summary: String(e.summary || '').trim().slice(0, 1000),
      category: String(e.category || 'fitur').trim().slice(0, 40),
      author: e.author ? String(e.author).trim().slice(0, 80) : undefined,
      items,
    });
  }
  return result;
}

const DEFAULT_EDGE_MESSAGE_TEMPLATES: MessageTemplatesMap = {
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

Sesuai ketentuan studio, mohon konfirmasi penyelesaian atau kepastian jadwal selambat-lambatnya 2x24 jam agar slot tanggal *{eventDate}* tidak dialihkan secara otomatis.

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

const MESSAGE_TEMPLATE_KEYS = Object.keys(DEFAULT_EDGE_MESSAGE_TEMPLATES) as MessageTemplateKey[];

function sanitizeMessageTemplatesMap(
  raw: unknown,
  fallbackFlags?: {
    autoSendConfirmation?: boolean;
    autoSendReminderH3?: boolean;
    autoSendReminderH1?: boolean;
  }
): MessageTemplatesMap {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const result = {} as MessageTemplatesMap;
  for (const key of MESSAGE_TEMPLATE_KEYS) {
    const item = input[key];
    const itemObj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    let defaultEnabled = DEFAULT_EDGE_MESSAGE_TEMPLATES[key].enabled;
    if (key === 'order_created' && fallbackFlags?.autoSendConfirmation !== undefined) {
      defaultEnabled = Boolean(fallbackFlags.autoSendConfirmation);
    } else if (key === 'reminder_h3' && fallbackFlags?.autoSendReminderH3 !== undefined) {
      defaultEnabled = Boolean(fallbackFlags.autoSendReminderH3);
    } else if (key === 'reminder_h1' && fallbackFlags?.autoSendReminderH1 !== undefined) {
      defaultEnabled = Boolean(fallbackFlags.autoSendReminderH1);
    }
    const rawContent = typeof itemObj.content === 'string' ? itemObj.content : '';
    result[key] = {
      enabled: itemObj.enabled !== undefined ? Boolean(itemObj.enabled) : defaultEnabled,
      content:
        rawContent.trim().length > 0
          ? rawContent.slice(0, 4000)
          : DEFAULT_EDGE_MESSAGE_TEMPLATES[key].content,
    };
  }
  return result;
}

const VALID_ROLES: UserRole[] = ['Super Admin', 'Owner', 'Admin', 'Client'];
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE_NAME = 'aura_session';

const ALLOWED_MEDIA_FOLDERS = new Set([
  'logos',
  'packages',
  'portfolio',
  'hero',
  'blog',
  'receipts',
  'checkout',
  'misc',
]);

const ALLOWED_PUBLIC_MIME_EXT: Record<string, string> = {
  'image/webp': 'webp',
};

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/webp': 'webp',
};

const SUPABASE_CORE_TABLES = [
  'mua_packages',
  'mua_bookings',
  'mua_portfolio',
  'mua_reviews',
  'mua_schedule_blocks',
  'mua_cash_accounts',
  'mua_payment_transactions',
  'mua_atelier_config',
];

const SUPABASE_ALL_TABLES = [...SUPABASE_CORE_TABLES, 'mua_users', 'mua_tenants'];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    ...(extraHeaders || {}),
  };
  return withSecurityHeaders(
    new Response(JSON.stringify(data), {
      status,
      headers,
    })
  );
}

// --- COOKIES & CSRF HELPERS ---

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsEdgeRequest(request: Request, url: URL): boolean {
  if (url.protocol === 'https:') return true;
  const proto = String(request.headers.get('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

function buildSessionCookieHeader(token: string, isHttps: boolean, maxAgeSec: number): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : '',
  ].filter(Boolean);
  return attrs.join('; ');
}

function extractTokenFromEdgeRequest(request: Request): {
  token: string | null;
  viaCookie: boolean;
} {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (match && match[1]) {
    return { token: match[1].trim(), viaCookie: false };
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function hasValidCookieCsrf(request: Request, url: URL): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (request.headers.get('x-requested-with') === 'XMLHttpRequest') return true;
  const origin = request.headers.get('origin');
  const host = String(
    request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host || ''
  )
    .split(',')[0]
    .trim();
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

// --- VALIDATORS ---

function isBlockedPrivateHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

function validateSafeHttpsUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname || isBlockedPrivateHostname(parsed.hostname)) return null;
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function validateR2AccountId(raw: string): string | null {
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{8,64}$/.test(trimmed) ? trimmed : null;
}

function validateR2BucketName(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(trimmed) ? trimmed : null;
}

function sanitizeFolder(folder: unknown): string {
  const f = String(folder || 'misc').trim().toLowerCase();
  return ALLOWED_MEDIA_FOLDERS.has(f) ? f : 'misc';
}

function getAllowedMimeExtension(contentType: string): string | null {
  const clean = contentType.split(';')[0].trim().toLowerCase();
  return ALLOWED_MIME_EXT[clean] || null;
}

function getAllowedPublicMimeExtension(contentType: string): string | null {
  const clean = contentType.split(';')[0].trim().toLowerCase();
  return ALLOWED_PUBLIC_MIME_EXT[clean] || null;
}

function isValidWebpBinary(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 12) return false;
  return (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(username);
}

function normalizeServerPhone(phone: string): string {
  let cleaned = String(phone || '').replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) cleaned = '62' + cleaned.slice(1);
  else if (cleaned.startsWith('8')) cleaned = '62' + cleaned;
  return cleaned;
}

// --- WEB CRYPTO HELPERS ---

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeString(str: string): string {
  return base64UrlEncodeBytes(textEncoder.encode(str));
}

function base64UrlDecodeString(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return textDecoder.decode(bytes);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;
  try {
    const salt = hexToBytes(saltHex);
    const expected = hexToBytes(expectedHex);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(textEncoder.encode(password)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: toArrayBuffer(salt),
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return constantTimeEqual(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

async function createAuthToken(user: StoredUser, secret: string): Promise<string> {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: user.id,
    tenantId: sanitizeTenantId(user.tenant_id),
    role: user.role,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encodedPayload = base64UrlEncodeString(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    toArrayBuffer(textEncoder.encode(encodedPayload))
  );
  return `${encodedPayload}.${base64UrlEncodeBytes(new Uint8Array(sig))}`;
}

async function verifyAuthToken(token: string, secret: string): Promise<TokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(textEncoder.encode(secret)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const expectedSig = await crypto.subtle.sign(
      'HMAC',
      key,
      toArrayBuffer(textEncoder.encode(encodedPayload))
    );
    const expectedEncoded = base64UrlEncodeBytes(new Uint8Array(expectedSig));
    if (
      !constantTimeEqual(
        textEncoder.encode(encodedSig),
        textEncoder.encode(expectedEncoded)
      )
    ) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecodeString(encodedPayload)) as TokenPayload;
    if (!payload?.sub || !payload?.exp || payload.exp <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function getAuthSecret(env: PagesEnv): string | null {
  const raw = String(env.AUTH_SECRET || '').trim();
  if (raw.length >= 16) return raw;
  return null;
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    tenantId: sanitizeTenantId(u.tenant_id),
    username: u.username,
    email: u.email,
    name: u.name,
    role: u.role,
    avatar: u.avatar || undefined,
    whatsapp: u.whatsapp || undefined,
    createdAt: u.created_at,
  };
}

// --- SUPABASE EDGE HELPERS ---

function getSupabaseServerCreds(env: PagesEnv): { url: string; serviceKey: string } | null {
  const url = validateSafeHttpsUrl(String(env.SUPABASE_URL || ''));
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

function sbHeaders(apiKey: string, prefer?: string): Record<string, string> {
  const h: Record<string, string> = {
    apikey: apiKey,
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (prefer) h.Prefer = prefer;
  return h;
}

async function sbSelect(
  safeUrl: string,
  apiKey: string,
  table: string,
  query = 'select=*'
): Promise<Array<Record<string, unknown>>> {
  const res = await fetch(`${safeUrl}/rest/v1/${table}?${query}`, {
    method: 'GET',
    headers: sbHeaders(apiKey),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Supabase read ${table} HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
  const json = await res.json();
  return Array.isArray(json) ? (json as Array<Record<string, unknown>>) : [];
}

async function sbUpsert(
  safeUrl: string,
  apiKey: string,
  table: string,
  rows: unknown[],
  conflictCol = 'id'
): Promise<void> {
  if (rows.length === 0) return;
  const res = await fetch(
    `${safeUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictCol)}`,
    {
      method: 'POST',
      headers: sbHeaders(apiKey, 'resolution=merge-duplicates'),
      body: JSON.stringify(rows),
    }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Supabase upsert ${table} HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
}

async function sbDeleteById(
  safeUrl: string,
  apiKey: string,
  table: string,
  id: string
): Promise<void> {
  const res = await fetch(`${safeUrl}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: sbHeaders(apiKey),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Supabase delete ${table} HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
}

function normalizeEdgeTenantCode(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  if (/^\d+$/.test(cleaned)) {
    return cleaned.length === 1 ? `0${cleaned}` : cleaned.slice(0, 6);
  }
  return cleaned.slice(0, 6);
}

function getNextAvailableEdgeTenantCode(usedCodes: Iterable<string>): string {
  const used = new Set<string>();
  for (const c of usedCodes) {
    const norm = normalizeEdgeTenantCode(c);
    if (norm) used.add(norm);
  }
  used.add('01');
  let n = 2;
  while (used.has(String(n).padStart(2, '0'))) {
    n += 1;
  }
  return String(n).padStart(2, '0');
}

const runtimeEdgeTenantCodes = new Map<string, string>();

async function readEdgeTenantCodesMap(env: PagesEnv): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  try {
    const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
    if (saved.tenantCodes && typeof saved.tenantCodes === 'object') {
      for (const [k, v] of Object.entries(saved.tenantCodes as Record<string, unknown>)) {
        const norm = normalizeEdgeTenantCode(v);
        if (norm) map[sanitizeTenantId(k)] = norm;
      }
    }
  } catch {
    // ignore read error
  }
  for (const [k, v] of runtimeEdgeTenantCodes.entries()) {
    const norm = normalizeEdgeTenantCode(v);
    if (norm) map[k] = norm;
  }
  return map;
}

async function writeEdgeTenantCode(
  env: PagesEnv,
  tenantId: string,
  rawCode: string
): Promise<string> {
  const tid = sanitizeTenantId(tenantId);
  const normCode = normalizeEdgeTenantCode(rawCode) || (tid === 'default' ? '01' : '');
  if (!normCode) {
    throw new Error('Kode tenant tidak valid.');
  }
  runtimeEdgeTenantCodes.set(tid, normCode);

  const sb = getSupabaseServerCreds(env);
  if (sb) {
    const existingRows = await sbSelect(
      sb.url,
      sb.serviceKey,
      'mua_atelier_config',
      'id=eq.default&select=*'
    ).catch(() => []);
    const row = existingRows[0] || {};
    const existingIntegrationCfg =
      row.integration_config && typeof row.integration_config === 'object'
        ? (row.integration_config as Record<string, unknown>)
        : {};
    const currentCodes =
      existingIntegrationCfg.tenantCodes && typeof existingIntegrationCfg.tenantCodes === 'object'
        ? (existingIntegrationCfg.tenantCodes as Record<string, unknown>)
        : {};

    await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
      {
        id: 'default',
        tenant_id: 'default',
        profile:
          row.profile && typeof row.profile === 'object'
            ? row.profile
            : { atelierName: 'Aura Atelier Makeup' },
        homepage_config:
          row.homepage_config && typeof row.homepage_config === 'object' ? row.homepage_config : {},
        integration_config: {
          ...existingIntegrationCfg,
          tenantCodes: {
            ...currentCodes,
            [tid]: normCode,
          },
        },
        updated_at: new Date().toISOString(),
      },
    ]).catch(() => {});
  }

  return normCode;
}

function attachDeterministicEdgeTenantCodes(
  tenants: TenantServerRecord[],
  storedCodes: Record<string, string>
): TenantServerRecord[] {
  const used = new Set<string>();
  const resolved = new Map<string, string>();

  for (const t of tenants) {
    const explicit = normalizeEdgeTenantCode(storedCodes[t.id] || t.tenantCode || '');
    if (explicit && !used.has(explicit)) {
      used.add(explicit);
      resolved.set(t.id, explicit);
    } else if (t.id === 'default' && !used.has('01')) {
      used.add('01');
      resolved.set(t.id, '01');
    }
  }

  let nextNum = 2;
  for (const t of tenants) {
    if (!resolved.has(t.id)) {
      while (used.has(String(nextNum).padStart(2, '0'))) {
        nextNum += 1;
      }
      const assigned = String(nextNum).padStart(2, '0');
      used.add(assigned);
      resolved.set(t.id, assigned);
      nextNum += 1;
    }
  }

  return tenants.map((t) => ({
    ...t,
    tenantCode: resolved.get(t.id) || '01',
  }));
}

function mapTenantRowToRecord(row: Record<string, unknown>): TenantServerRecord {
  const rowCode = row.tenant_code ? normalizeEdgeTenantCode(row.tenant_code) || undefined : undefined;
  return {
    id: sanitizeTenantId(row.id),
    tenantCode: rowCode,
    slug: sanitizeTenantId(row.slug || row.id),
    name: String(row.name || 'Studio MUA').trim(),
    domains: normalizeDomainsList(row.domains),
    primaryDomain: row.primary_domain
      ? normalizeDomainHost(String(row.primary_domain)) || undefined
      : undefined,
    status: row.status === 'suspended' ? 'suspended' : 'active',
    plan: String(row.plan || 'pro').trim(),
    ownerEmail: row.owner_email ? String(row.owner_email).trim() : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapTenantRecordToRow(t: TenantServerRecord): Record<string, unknown> {
  return {
    id: sanitizeTenantId(t.id),
    slug: sanitizeTenantId(t.slug),
    name: t.name,
    domains: normalizeDomainsList(t.domains),
    primary_domain: t.primaryDomain || null,
    status: t.status === 'suspended' ? 'suspended' : 'active',
    plan: t.plan || 'pro',
    owner_email: t.ownerEmail || null,
    notes: t.notes || null,
    created_at: t.createdAt,
    updated_at: t.updatedAt || new Date().toISOString(),
  };
}

function toPublicTenantSummary(t: TenantServerRecord) {
  return {
    id: t.id,
    tenantCode: normalizeEdgeTenantCode(t.tenantCode) || '01',
    slug: t.slug,
    name: t.name,
    primaryDomain: t.primaryDomain,
    domains: t.domains,
    status: t.status,
    plan: t.plan,
  };
}

async function listTenantsFromEdgeDb(env: PagesEnv): Promise<TenantServerRecord[]> {
  const sb = getSupabaseServerCreds(env);
  const storedCodes = await readEdgeTenantCodesMap(env);
  if (!sb) return attachDeterministicEdgeTenantCodes([DEFAULT_TENANT_RECORD], storedCodes);
  try {
    const rows = await sbSelect(sb.url, sb.serviceKey, 'mua_tenants', 'select=*&order=created_at.asc');
    const rawList = rows.map(mapTenantRowToRecord);
    const withDefault = rawList.some((t) => t.id === 'default')
      ? rawList
      : [DEFAULT_TENANT_RECORD, ...rawList];
    return attachDeterministicEdgeTenantCodes(withDefault, storedCodes);
  } catch {
    return attachDeterministicEdgeTenantCodes([DEFAULT_TENANT_RECORD], storedCodes);
  }
}

async function resolveTenantByEdgeRequest(params: {
  env: PagesEnv;
  host?: string;
  slugOverride?: string;
  tenantIdOverride?: string;
}): Promise<TenantServerRecord> {
  const tenants = await listTenantsFromEdgeDb(params.env);
  if (params.tenantIdOverride) {
    const tid = sanitizeTenantId(params.tenantIdOverride);
    const matched = tenants.find((t) => t.id === tid);
    if (matched) return matched;
  }
  if (params.slugOverride) {
    const slug = sanitizeTenantId(params.slugOverride);
    const matched = tenants.find((t) => t.slug === slug || t.id === slug);
    if (matched) return matched;
  }

  const rawHost = String(params.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
  if (rawHost && rawHost !== 'localhost' && !rawHost.startsWith('127.0.0.1')) {
    const noWww = rawHost.startsWith('www.') ? rawHost.slice(4) : rawHost;
    const withWww = rawHost.startsWith('www.') ? rawHost : `www.${rawHost}`;
    const byDomain = tenants.find((t) => {
      if (t.primaryDomain && (t.primaryDomain === rawHost || t.primaryDomain === noWww)) {
        return true;
      }
      return t.domains.some((d) => d === rawHost || d === noWww || d === withWww);
    });
    if (byDomain) return byDomain;

    const parts = noWww.split('.').filter(Boolean);
    if (parts.length >= 3) {
      const subSlug = sanitizeTenantId(parts[0]);
      if (subSlug && subSlug !== 'www' && subSlug !== 'app' && subSlug !== 'api') {
        const bySub = tenants.find((t) => t.slug === subSlug && t.id !== 'default');
        if (bySub) return bySub;
      }
    }
  }

  return tenants.find((t) => t.id === 'default') || DEFAULT_TENANT_RECORD;
}

async function resolveDomainTenantEdge(
  request: Request,
  env: PagesEnv,
  url: URL
): Promise<TenantServerRecord> {
  const host = String(
    request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host || ''
  );
  const slugOverride =
    String(url.searchParams.get('tenant') || '').trim() ||
    String(request.headers.get('x-tenant-slug') || '').trim();
  return resolveTenantByEdgeRequest({
    env,
    host,
    slugOverride: slugOverride || undefined,
  });
}

async function resolveEffectiveTenantEdge(
  request: Request,
  env: PagesEnv,
  url: URL,
  authUser?: StoredUser | null
): Promise<{
  domainTenant: TenantServerRecord;
  effectiveTenant: TenantServerRecord;
  effectiveTenantId: string;
  userMatchesDomain: boolean;
}> {
  const domainTenant = await resolveDomainTenantEdge(request, env, url);
  const tenants = await listTenantsFromEdgeDb(env);
  const requestedTenantIdHeader = String(request.headers.get('x-tenant-id') || '').trim();
  const explicitSlug =
    String(url.searchParams.get('tenant') || '').trim() ||
    String(request.headers.get('x-tenant-slug') || '').trim();

  if (authUser?.role === 'Super Admin') {
    if (requestedTenantIdHeader) {
      const tid = sanitizeTenantId(requestedTenantIdHeader);
      const target = tenants.find((t) => t.id === tid);
      if (target) {
        return {
          domainTenant,
          effectiveTenant: target,
          effectiveTenantId: target.id,
          userMatchesDomain: true,
        };
      }
    }
    return {
      domainTenant,
      effectiveTenant: domainTenant,
      effectiveTenantId: domainTenant.id,
      userMatchesDomain: true,
    };
  }

  if (authUser) {
    const userTid = sanitizeTenantId(authUser.tenant_id);
    const userTenant =
      tenants.find((t) => t.id === userTid) ||
      ({
        ...DEFAULT_TENANT_RECORD,
        id: userTid,
        slug: userTid,
      } as TenantServerRecord);

    const hasExplicitNonDefaultDomain = domainTenant.id !== 'default' || Boolean(explicitSlug);
    const matchesDomain = !hasExplicitNonDefaultDomain || domainTenant.id === userTid;
    return {
      domainTenant,
      effectiveTenant: matchesDomain ? userTenant : domainTenant,
      effectiveTenantId: matchesDomain ? userTid : domainTenant.id,
      userMatchesDomain: matchesDomain,
    };
  }

  return {
    domainTenant,
    effectiveTenant: domainTenant,
    effectiveTenantId: domainTenant.id,
    userMatchesDomain: false,
  };
}

async function syncSupabaseTable(
  safeUrl: string,
  apiKey: string,
  table: string,
  rows: Array<Record<string, unknown>>,
  conflictCol = 'id',
  tenantId = 'default',
  keyCol = conflictCol
): Promise<void> {
  const tid = sanitizeTenantId(tenantId);
  if (rows.length > 0) {
    // Prevent cross-tenant primary key overwrite when syncing by single-column id
    if (keyCol === 'id' && !conflictCol.includes(',')) {
      const incomingIds = Array.from(
        new Set(rows.map((r) => String(r.id ?? '').trim()).filter(Boolean))
      );
      for (let i = 0; i < incomingIds.length; i += 50) {
        const chunk = incomingIds.slice(i, i + 50);
        const inList = chunk
          .map((id) => encodeURIComponent(`"${id.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`))
          .join(',');
        const foreignRows = await sbSelect(
          safeUrl,
          apiKey,
          table,
          `tenant_id=neq.${encodeURIComponent(tid)}&id=in.(${inList})&select=id`
        );
        if (foreignRows.length > 0) {
          throw new Error(
            `Konflik ID data lintas tenant terdeteksi pada tabel ${table}. Sinkronisasi dibatalkan demi keamanan isolasi data.`
          );
        }
      }
    }

    try {
      await sbUpsert(safeUrl, apiKey, table, rows, conflictCol);
    } catch (err) {
      if (conflictCol.includes(',') && keyCol !== conflictCol) {
        await sbUpsert(safeUrl, apiKey, table, rows, keyCol);
      } else {
        throw err;
      }
    }
  }

  // Reconcile deletions strictly within target tenant
  const existingRows = await sbSelect(
    safeUrl,
    apiKey,
    table,
    `tenant_id=eq.${encodeURIComponent(tid)}&select=${encodeURIComponent(keyCol)}`
  );
  const keepKeys = new Set(rows.map((r) => String(r[keyCol] ?? '')));
  const staleKeys = existingRows
    .map((r) => String(r[keyCol] ?? ''))
    .filter((k) => k && !keepKeys.has(k));

  for (let i = 0; i < staleKeys.length; i += 50) {
    const chunk = staleKeys.slice(i, i + 50);
    const inList = chunk
      .map((k) => encodeURIComponent(`"${k.replace(/"/g, '\\"')}"`))
      .join(',');
    const delRes = await fetch(
      `${safeUrl}/rest/v1/${table}?tenant_id=eq.${encodeURIComponent(tid)}&${encodeURIComponent(keyCol)}=in.(${inList})`,
      {
        method: 'DELETE',
        headers: sbHeaders(apiKey),
      }
    );
    if (!delRes.ok) {
      const txt = await delRes.text();
      throw new Error(`Supabase delete ${table} HTTP ${delRes.status}: ${txt.slice(0, 160)}`);
    }
  }
}

// --- ROW MAPPERS ---

function mapPackageToRow(pkg: Record<string, unknown>, tenantId = 'default') {
  return {
    id: pkg.id,
    tenant_id: sanitizeTenantId(tenantId),
    name: pkg.name,
    category: pkg.category,
    service_division: pkg.serviceDivision || 'makeup',
    price: Number(pkg.price || 0),
    duration_hours: Number(pkg.durationHours || 3),
    down_payment_min: Number(pkg.downPaymentMin || 0),
    description: pkg.description || '',
    inclusions: Array.isArray(pkg.inclusions) ? pkg.inclusions : [],
    is_popular: Boolean(pkg.isPopular),
    image: pkg.image || null,
    tagline: pkg.tagline || null,
  };
}

function mapRowToPackage(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    serviceDivision: (row.service_division as 'makeup' | 'decor' | undefined) || 'makeup',
    price: Number(row.price || 0),
    durationHours: Number(row.duration_hours || 3),
    downPaymentMin: Number(row.down_payment_min || 0),
    description: row.description || '',
    inclusions: Array.isArray(row.inclusions) ? row.inclusions : [],
    isPopular: Boolean(row.is_popular),
    image: row.image || undefined,
    tagline: row.tagline || undefined,
  };
}

const BOOKING_META_KEYS = [
  'cartItems',
  'promoCode',
  'promoId',
  'paymentPlan',
  'paymentMethod',
  'selectedBankAccountId',
  'selectedBankName',
  'paymentSenderName',
  'eventLocationMapsUrl',
  'decorColorTheme',
  'decorLoadingTime',
  'decorMoodboardUrl',
  'readyTime',
  'hairOrHijabStyle',
  'lookReferenceUrl',
  'estimatedGuests',
  'eventLocationLatitude',
  'eventLocationLongitude',
  'estimatedDistanceKm',
] as const;

function mapBookingToRow(b: Record<string, unknown>, tenantId = 'default') {
  const baseStatus =
    b.reminderStatus && typeof b.reminderStatus === 'object'
      ? { ...(b.reminderStatus as Record<string, unknown>) }
      : {};
  delete baseStatus._meta;

  const meta: Record<string, unknown> = {};
  for (const key of BOOKING_META_KEYS) {
    if (b[key] !== undefined && b[key] !== null) {
      meta[key] = b[key];
    }
  }

  const reminderStatusPayload =
    Object.keys(meta).length > 0 ? { ...baseStatus, _meta: meta } : baseStatus;

  return {
    id: b.id,
    tenant_id: sanitizeTenantId(tenantId),
    booking_code: b.bookingCode,
    client_code: b.clientCode || null,
    so_code: b.soCode || null,
    bl_code: b.blCode || null,
    in_code: b.inCode || null,
    so_confirmed_at: b.soConfirmedAt || null,
    bl_confirmed_at: b.blConfirmedAt || null,
    in_created_at: b.inCreatedAt || null,
    booking_category: b.bookingCategory || 'makeup',
    decor_event_type: b.decorEventType || null,
    decor_width_meters:
      b.decorWidthMeters !== undefined && b.decorWidthMeters !== null
        ? Number(b.decorWidthMeters)
        : null,
    partner_name: b.partnerName || null,
    parents_name: b.parentsName || null,
    akad_time: b.akadTime || null,
    additional_makeup_count:
      b.additionalMakeupCount !== undefined && b.additionalMakeupCount !== null
        ? Number(b.additionalMakeupCount)
        : 0,
    social_media_handle: b.socialMediaHandle || null,
    decor_package_id: b.decorPackageId || null,
    decor_package_name: b.decorPackageName || null,
    decor_price:
      b.decorPrice !== undefined && b.decorPrice !== null ? Number(b.decorPrice) : null,
    makeup_price:
      b.makeupPrice !== undefined && b.makeupPrice !== null ? Number(b.makeupPrice) : null,
    client_name: b.clientName,
    client_phone: b.clientPhone,
    client_email: b.clientEmail || null,
    service_id: b.serviceId || null,
    service_name: b.serviceName,
    event_date: b.eventDate,
    event_time: b.eventTime,
    event_location: b.eventLocation,
    guest_count: Number(b.guestCount || 1),
    notes: b.notes || null,
    subtotal_price: b.subtotalPrice !== undefined ? Number(b.subtotalPrice) : null,
    discount: b.discount !== undefined ? Number(b.discount) : 0,
    total_price: Number(b.totalPrice || 0),
    dp_paid: Number(b.dpPaid || 0),
    payment_status: b.paymentStatus || 'unpaid',
    payment_receipt_url: b.paymentReceiptUrl || null,
    payment_receipt_date: b.paymentReceiptDate || null,
    rundown: Array.isArray(b.rundown) ? b.rundown : [],
    assigned_assistant: b.assignedAssistant || null,
    dress_notes: b.dressNotes || null,
    skin_notes: b.skinNotes || null,
    status: b.status || 'pending',
    created_at: b.createdAt || new Date().toISOString(),
    reminder_status: reminderStatusPayload,
    reminder_logs: Array.isArray(b.reminderLogs) ? b.reminderLogs : [],
  };
}

function mapRowToBooking(row: Record<string, unknown>) {
  const rawReminder =
    row.reminder_status && typeof row.reminder_status === 'object'
      ? { ...(row.reminder_status as Record<string, unknown>) }
      : {};
  const meta =
    rawReminder._meta && typeof rawReminder._meta === 'object'
      ? (rawReminder._meta as Record<string, unknown>)
      : {};
  delete rawReminder._meta;

  const extraFields: Record<string, unknown> = {};
  for (const key of BOOKING_META_KEYS) {
    if (meta[key] !== undefined && meta[key] !== null) {
      extraFields[key] = meta[key];
    }
  }

  return {
    ...extraFields,
    id: row.id,
    bookingCode: row.booking_code,
    clientCode: row.client_code || undefined,
    soCode: row.so_code || undefined,
    blCode: row.bl_code || undefined,
    inCode: row.in_code || undefined,
    soConfirmedAt: row.so_confirmed_at || undefined,
    blConfirmedAt: row.bl_confirmed_at || undefined,
    inCreatedAt: row.in_created_at || undefined,
    bookingCategory:
      (row.booking_category as 'decor' | 'makeup' | 'both' | undefined) || undefined,
    decorEventType: row.decor_event_type || undefined,
    decorWidthMeters:
      row.decor_width_meters !== null && row.decor_width_meters !== undefined
        ? Number(row.decor_width_meters)
        : undefined,
    partnerName: row.partner_name || undefined,
    parentsName: row.parents_name || undefined,
    akadTime: row.akad_time || undefined,
    additionalMakeupCount:
      row.additional_makeup_count !== null && row.additional_makeup_count !== undefined
        ? Number(row.additional_makeup_count)
        : undefined,
    socialMediaHandle: row.social_media_handle || undefined,
    decorPackageId: row.decor_package_id || undefined,
    decorPackageName: row.decor_package_name || undefined,
    decorPrice:
      row.decor_price !== null && row.decor_price !== undefined
        ? Number(row.decor_price)
        : undefined,
    makeupPrice:
      row.makeup_price !== null && row.makeup_price !== undefined
        ? Number(row.makeup_price)
        : undefined,
    clientName: row.client_name,
    clientPhone: row.client_phone,
    clientEmail: row.client_email || undefined,
    serviceId: row.service_id || '',
    serviceName: row.service_name,
    eventDate: row.event_date,
    eventTime: row.event_time,
    eventLocation: row.event_location,
    guestCount: Number(row.guest_count || 1),
    notes: row.notes || undefined,
    subtotalPrice:
      row.subtotal_price !== null && row.subtotal_price !== undefined
        ? Number(row.subtotal_price)
        : undefined,
    discount:
      row.discount !== null && row.discount !== undefined ? Number(row.discount) : undefined,
    totalPrice: Number(row.total_price || 0),
    dpPaid: Number(row.dp_paid || 0),
    paymentStatus: row.payment_status || 'unpaid',
    paymentReceiptUrl: row.payment_receipt_url || undefined,
    paymentReceiptDate: row.payment_receipt_date || undefined,
    rundown: Array.isArray(row.rundown) ? row.rundown : [],
    assignedAssistant: row.assigned_assistant || undefined,
    dressNotes: row.dress_notes || undefined,
    skinNotes: row.skin_notes || undefined,
    status: row.status || 'pending',
    createdAt: row.created_at || new Date().toISOString(),
    reminderStatus: rawReminder,
    reminderLogs: Array.isArray(row.reminder_logs) ? row.reminder_logs : [],
  };
}

function mapPortfolioToRow(item: Record<string, unknown>, tenantId = 'default') {
  return {
    id: item.id,
    tenant_id: sanitizeTenantId(tenantId),
    title: item.title,
    category: item.category,
    client_name: item.clientName || '',
    date: item.date || '',
    image: item.image,
    before_image: item.beforeImage || null,
    makeup_look: item.makeupLook || '',
    complexion_type: item.complexionType || '',
    products_used: Array.isArray(item.productsUsed) ? item.productsUsed : [],
    description: item.description || '',
    is_featured: Boolean(item.isFeatured),
  };
}

function mapRowToPortfolio(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    clientName: row.client_name || '',
    date: row.date || '',
    image: row.image,
    beforeImage: row.before_image || undefined,
    makeupLook: row.makeup_look || '',
    complexionType: row.complexion_type || '',
    productsUsed: Array.isArray(row.products_used) ? row.products_used : [],
    description: row.description || '',
    isFeatured: Boolean(row.is_featured),
  };
}

function mapReviewToRow(rev: Record<string, unknown>, tenantId = 'default') {
  return {
    id: rev.id,
    tenant_id: sanitizeTenantId(tenantId),
    client_name: rev.clientName,
    event_type: rev.eventType,
    rating: Number(rev.rating || 5),
    comment: rev.comment,
    event_date: rev.eventDate || '',
    client_photo: rev.clientPhoto || null,
    verified_booking_code: rev.verifiedBookingCode || null,
    is_published: rev.isPublished !== false,
    admin_reply: rev.adminReply || null,
    created_at: rev.createdAt || new Date().toISOString(),
  };
}

function mapRowToReview(row: Record<string, unknown>) {
  return {
    id: row.id,
    clientName: row.client_name,
    eventType: row.event_type,
    rating: Number(row.rating || 5),
    comment: row.comment,
    eventDate: row.event_date || '',
    clientPhoto: row.client_photo || undefined,
    verifiedBookingCode: row.verified_booking_code || undefined,
    isPublished: row.is_published !== false,
    adminReply: row.admin_reply || undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function mapScheduleToRow(s: Record<string, unknown>, tenantId = 'default') {
  return {
    tenant_id: sanitizeTenantId(tenantId),
    date: s.date,
    reason: s.reason,
    is_full_day_blocked: s.isFullDayBlocked !== false,
  };
}

function mapRowToSchedule(row: Record<string, unknown>) {
  return {
    date: row.date,
    reason: row.reason,
    isFullDayBlocked: row.is_full_day_blocked !== false,
  };
}

function mapCashAccountToRow(acc: Record<string, unknown>, tenantId = 'default') {
  return {
    id: acc.id,
    tenant_id: sanitizeTenantId(tenantId),
    name: acc.name,
    type: acc.type,
    account_number: acc.accountNumber || null,
    account_holder: acc.accountHolder || null,
    opening_balance: Number(acc.openingBalance || 0),
    is_active: acc.isActive !== false,
  };
}

function mapRowToCashAccount(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    accountNumber: row.account_number || undefined,
    accountHolder: row.account_holder || undefined,
    openingBalance: Number(row.opening_balance || 0),
    isActive: row.is_active !== false,
  };
}

const TX_META_PREFIX = '\n<!--TX_META:';
const TX_META_SUFFIX = '-->';

function encodeTxNotesWithMeta(tx: Record<string, unknown>): string | null {
  const baseNotes = typeof tx.notes === 'string'
    ? tx.notes.replace(/\n?<!--TX_META:[\s\S]*?-->/g, '').trim()
    : '';
  const meta: Record<string, unknown> = {};
  if (tx.verificationStatus === 'pending' || tx.verificationStatus === 'verified' || tx.verificationStatus === 'rejected') {
    meta.verificationStatus = tx.verificationStatus;
  }
  if (tx.receiptUrl) meta.receiptUrl = sanitizeEdgeDisplayUrl(tx.receiptUrl);
  if (tx.senderName) meta.senderName = String(tx.senderName).trim().slice(0, 120);
  if (tx.submittedBy === 'client' || tx.submittedBy === 'admin') meta.submittedBy = tx.submittedBy;
  if (tx.verifiedBy) meta.verifiedBy = String(tx.verifiedBy).trim().slice(0, 120);
  if (tx.verifiedAt) meta.verifiedAt = String(tx.verifiedAt).trim().slice(0, 60);
  if (tx.rejectionReason) meta.rejectionReason = String(tx.rejectionReason).trim().slice(0, 300);

  if (Object.keys(meta).length === 0) return baseNotes || null;
  return `${baseNotes}${TX_META_PREFIX}${JSON.stringify(meta)}${TX_META_SUFFIX}`;
}

function decodeTxNotesWithMeta(rawNotes: unknown): {
  notes?: string;
  meta: Record<string, unknown>;
} {
  if (typeof rawNotes !== 'string' || !rawNotes) return { notes: undefined, meta: {} };
  const idx = rawNotes.indexOf('<!--TX_META:');
  if (idx === -1) return { notes: rawNotes || undefined, meta: {} };
  const endIdx = rawNotes.indexOf(TX_META_SUFFIX, idx);
  const cleanNotes = rawNotes.slice(0, idx).trim();
  let meta: Record<string, unknown> = {};
  if (endIdx !== -1) {
    try {
      const parsed = JSON.parse(rawNotes.slice(idx + '<!--TX_META:'.length, endIdx));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
  }
  return { notes: cleanNotes || undefined, meta };
}

function mapTxToRow(tx: Record<string, unknown>, tenantId = 'default') {
  return {
    id: tx.id,
    tenant_id: sanitizeTenantId(tenantId),
    receipt_code: tx.receiptCode,
    date: tx.date,
    booking_id: tx.bookingId || null,
    client_code: tx.clientCode || null,
    client_name: tx.clientName || null,
    invoice_code: tx.invoiceCode || null,
    account_id: tx.accountId,
    account_name: tx.accountName,
    direction: tx.direction,
    category: tx.category,
    amount: Number(tx.amount || 0),
    method: tx.method,
    notes: encodeTxNotesWithMeta(tx),
    created_at: tx.createdAt || new Date().toISOString(),
  };
}

function mapRowToTx(row: Record<string, unknown>) {
  const { notes, meta } = decodeTxNotesWithMeta(row.notes);
  return {
    id: row.id,
    receiptCode: row.receipt_code,
    date: row.date,
    bookingId: row.booking_id || undefined,
    clientCode: row.client_code || undefined,
    clientName: row.client_name || undefined,
    invoiceCode: row.invoice_code || undefined,
    accountId: row.account_id,
    accountName: row.account_name,
    direction: row.direction,
    category: row.category,
    amount: Number(row.amount || 0),
    method: row.method,
    notes,
    createdAt: row.created_at || new Date().toISOString(),
    verificationStatus:
      meta.verificationStatus === 'pending' ||
      meta.verificationStatus === 'verified' ||
      meta.verificationStatus === 'rejected'
        ? meta.verificationStatus
        : undefined,
    receiptUrl: sanitizeEdgeDisplayUrl(meta.receiptUrl),
    senderName: meta.senderName ? String(meta.senderName) : undefined,
    submittedBy:
      meta.submittedBy === 'client' || meta.submittedBy === 'admin'
        ? meta.submittedBy
        : undefined,
    verifiedBy: meta.verifiedBy ? String(meta.verifiedBy) : undefined,
    verifiedAt: meta.verifiedAt ? String(meta.verifiedAt) : undefined,
    rejectionReason: meta.rejectionReason ? String(meta.rejectionReason) : undefined,
  };
}

// --- INTEGRATION CONFIG & ENV DIAGNOSTICS ---

async function readRawIntegrationState(
  env: PagesEnv,
  tenantId = 'default'
): Promise<Partial<IntegrationRuntimeConfig> & { fonnteToken?: string }> {
  const tid = sanitizeTenantId(tenantId);
  let saved: Partial<IntegrationRuntimeConfig> & { fonnteToken?: string } = {};
  const sb = getSupabaseServerCreds(env);
  if (sb) {
    try {
      const rows = await sbSelect(
        sb.url,
        sb.serviceKey,
        'mua_atelier_config',
        `id=eq.${encodeURIComponent(tid)}&select=*`
      );
      if (rows[0]?.integration_config && typeof rows[0].integration_config === 'object') {
        saved = rows[0].integration_config as Partial<IntegrationRuntimeConfig> & {
          fonnteToken?: string;
        };
      }
    } catch {
      saved = {};
    }
  }
  return saved;
}

async function resolveEffectiveFonnteToken(
  env: PagesEnv,
  tenantId = 'default'
): Promise<{ token: string; source: 'tenant' | 'provider' | 'none' }> {
  const saved = await readRawIntegrationState(env, tenantId);
  const tenantToken = typeof saved.fonnteToken === 'string' ? saved.fonnteToken.trim() : '';
  if (tenantToken) {
    return { token: tenantToken, source: 'tenant' };
  }
  const providerToken = String(env.FONNTE_API_TOKEN || '').trim();
  if (providerToken) {
    return { token: providerToken, source: 'provider' };
  }
  return { token: '', source: 'none' };
}

async function getEnvDiagnostics(env: PagesEnv, tenantId = 'default') {
  const { token, source } = await resolveEffectiveFonnteToken(env, tenantId);
  return {
    hasFonnteToken: Boolean(token),
    hasProviderFonnteToken: Boolean(env.FONNTE_API_TOKEN?.trim()),
    fonnteTokenSource: source,
    hasSupabaseUrl: Boolean(env.SUPABASE_URL?.trim()),
    hasSupabaseAnonKey: Boolean(env.SUPABASE_ANON_KEY?.trim()),
    hasSupabaseServiceRole: Boolean(env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    hasR2AccountId: Boolean(env.R2_ACCOUNT_ID?.trim()),
    hasR2BucketName: Boolean(env.R2_BUCKET_NAME?.trim()),
    hasR2PublicDomain: Boolean(env.R2_PUBLIC_DOMAIN?.trim()),
    hasR2AccessKeyId: Boolean(env.R2_ACCESS_KEY_ID?.trim()) || Boolean(env.R2_BUCKET),
    hasR2SecretAccessKey: Boolean(env.R2_SECRET_ACCESS_KEY?.trim()) || Boolean(env.R2_BUCKET),
    hasR2Binding: Boolean(env.R2_BUCKET),
  };
}

async function readIntegrationConfig(
  env: PagesEnv,
  tenantId = 'default'
): Promise<IntegrationRuntimeConfig> {
  const tid = sanitizeTenantId(tenantId);
  const saved = await readRawIntegrationState(env, tid);
  const sb = getSupabaseServerCreds(env);

  const templates = sanitizeMessageTemplatesMap(saved.messageTemplates, {
    autoSendConfirmation: saved.autoSendConfirmation,
    autoSendReminderH3: saved.autoSendReminderH3,
    autoSendReminderH1: saved.autoSendReminderH1,
  });

  const rawTenantToken = typeof saved.fonnteToken === 'string' ? saved.fonnteToken.trim() : '';
  const hasProviderFonnteToken = Boolean(env.FONNTE_API_TOKEN?.trim());
  const fonnteTokenSource: 'tenant' | 'provider' | 'none' = rawTenantToken
    ? 'tenant'
    : hasProviderFonnteToken
    ? 'provider'
    : 'none';

  return {
    supabaseUrl: String(env.SUPABASE_URL || saved.supabaseUrl || '').trim(),
    supabaseAnonKey: String(env.SUPABASE_ANON_KEY || saved.supabaseAnonKey || '').trim(),
    supabaseSyncEnabled: saved.supabaseSyncEnabled ?? Boolean(sb),
    r2AccountId: String(env.R2_ACCOUNT_ID || saved.r2AccountId || '').trim(),
    r2BucketName: String(env.R2_BUCKET_NAME || saved.r2BucketName || '').trim(),
    r2PublicDomain: String(env.R2_PUBLIC_DOMAIN || saved.r2PublicDomain || '').trim(),
    autoSendConfirmation: saved.autoSendConfirmation ?? templates.order_created.enabled,
    autoSendReminderH3: saved.autoSendReminderH3 ?? templates.reminder_h3.enabled,
    autoSendReminderH1: saved.autoSendReminderH1 ?? templates.reminder_h1.enabled,
    messageTemplates: templates,
    changelogs: sanitizeEdgeChangelogs(saved.changelogs),
    hasTenantFonnteToken: Boolean(rawTenantToken),
    tenantFonnteTokenMasked: maskSecretToken(rawTenantToken),
    hasProviderFonnteToken,
    fonnteTokenSource,
  };
}

interface EdgePlatformServicePlan {
  id: string;
  code: string;
  name: string;
  category: string;
  division: string;
  billingCycle: 'monthly' | 'yearly';
  defaultPrice: number;
  description: string;
  features: string[];
  isPopular: boolean;
  isActive: boolean;
}

interface EdgeTenantSubscriptionMeta {
  serviceId: string;
  serviceName: string;
  plan: string;
  billingCycle: 'monthly' | 'yearly';
  price: number;
  subscribedAt: string;
  expiresAt: string;
}

const DEFAULT_EDGE_PLATFORM_SERVICES: EdgePlatformServicePlan[] = [
  {
    id: 'plan-starter-monthly',
    code: 'starter',
    name: 'Paket Starter Bulanan',
    category: 'subscription',
    division: 'platform',
    billingCycle: 'monthly',
    defaultPrice: 150000,
    description: 'Paket langganan bulanan untuk studio rias & dekorasi pemula dengan subdomain bawaan.',
    features: [
      'Subdomain studio khusus (studio.domain)',
      'Manajemen Sales Order, Booking & Invoice PDF',
      'Kalender Jadwal & Katalog Layanan',
      'Notifikasi WhatsApp Fonnte Default Penyedia',
    ],
    isPopular: false,
    isActive: true,
  },
  {
    id: 'plan-pro-monthly',
    code: 'pro',
    name: 'Paket Pro Bulanan',
    category: 'subscription',
    division: 'platform',
    billingCycle: 'monthly',
    defaultPrice: 350000,
    description: 'Paket bulanan favorit dengan custom domain studio, token WhatsApp Fonnte sendiri, dan storage R2.',
    features: [
      'Custom Domain Studio Sendiri (CNAME / Domain Pribadi)',
      'Token WhatsApp Fonnte Studio Sendiri + Fallback Penyedia',
      'Penyimpanan Portofolio & Bukti Transfer Cloudflare R2',
      'Multi-Admin & Kontrol Role Tim',
      'Laporan Keuangan, Kas/Bank & Pengeluaran',
    ],
    isPopular: true,
    isActive: true,
  },
  {
    id: 'plan-pro-yearly',
    code: 'pro-yearly',
    name: 'Paket Pro Tahunan (Hemat 2 Bulan)',
    category: 'subscription',
    division: 'platform',
    billingCycle: 'yearly',
    defaultPrice: 3500000,
    description: 'Langganan tahunan penuh dengan seluruh fitur Paket Pro lebih hemat 2 bulan biaya bulanan.',
    features: [
      'Semua Fitur Lengkap Paket Pro Bulanan',
      'Bayar 10 Bulan untuk Akses Penuh 12 Bulan',
      'Custom Domain Studio + Dukungan Setup DNS',
      'Prioritas Bantuan Teknis & Onboarding Studio',
    ],
    isPopular: true,
    isActive: true,
  },
  {
    id: 'plan-enterprise-yearly',
    code: 'enterprise',
    name: 'Paket Enterprise Tahunan',
    category: 'subscription',
    division: 'platform',
    billingCycle: 'yearly',
    defaultPrice: 7500000,
    description: 'Solusi lengkap skala enterprise & multi-tim untuk manajemen atelier wedding bervolume tinggi.',
    features: [
      'Unlimited Sales Order, Katalog Paket & Galeri Portofolio',
      'Kapasitas Penuh Media Cloudflare R2 & Custom Public Domain',
      'Kustomisasi Penuh Homepage Builder & Template Pesan',
      'Dukungan Prioritas & Pendampingan Sistem 24/7',
    ],
    isPopular: false,
    isActive: true,
  },
];

function sanitizeEdgePlatformServices(raw: unknown): EdgePlatformServicePlan[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_EDGE_PLATFORM_SERVICES.map((item) => ({ ...item, features: [...item.features] }));
  }
  const normalized: EdgePlatformServicePlan[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name || '').trim().slice(0, 120);
    if (!name) continue;
    const rawId = String(obj.id || `plan-${i + 1}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .slice(0, 64);
    const billingCycle = obj.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const rawCode = String(obj.code || rawId || 'pro')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .slice(0, 40);
    const features = Array.isArray(obj.features)
      ? obj.features.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 15)
      : [];
    normalized.push({
      id: rawId || `plan-${Date.now()}-${i}`,
      code: rawCode || 'pro',
      name,
      category: String(obj.category || 'subscription').trim().slice(0, 40) || 'subscription',
      division: String(obj.division || 'platform').trim().slice(0, 40) || 'platform',
      billingCycle,
      defaultPrice: Math.max(0, Math.round(Number(obj.defaultPrice) || 0)),
      description: String(obj.description || '').trim().slice(0, 500),
      features,
      isPopular: Boolean(obj.isPopular),
      isActive: obj.isActive !== false,
    });
  }
  return normalized.length > 0
    ? normalized
    : DEFAULT_EDGE_PLATFORM_SERVICES.map((item) => ({ ...item, features: [...item.features] }));
}

async function readEdgePlatformServices(env: PagesEnv): Promise<EdgePlatformServicePlan[]> {
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (Array.isArray(saved.platformServices) && saved.platformServices.length > 0) {
    return sanitizeEdgePlatformServices(saved.platformServices);
  }
  return DEFAULT_EDGE_PLATFORM_SERVICES.map((item) => ({ ...item, features: [...item.features] }));
}

async function writeEdgePlatformServices(
  env: PagesEnv,
  rawServices: unknown
): Promise<EdgePlatformServicePlan[]> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('Database Supabase belum terhubung di server.');
  }
  const sanitized = sanitizeEdgePlatformServices(rawServices);
  const existingRows = await sbSelect(
    sb.url,
    sb.serviceKey,
    'mua_atelier_config',
    'id=eq.default&select=*'
  ).catch(() => []);
  const row = existingRows[0] || {};
  const existingIntegrationCfg =
    row.integration_config && typeof row.integration_config === 'object'
      ? (row.integration_config as Record<string, unknown>)
      : {};
  await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
    {
      id: 'default',
      tenant_id: 'default',
      profile:
        row.profile && typeof row.profile === 'object'
          ? row.profile
          : { atelierName: 'Aura Atelier Makeup' },
      homepage_config:
        row.homepage_config && typeof row.homepage_config === 'object' ? row.homepage_config : {},
      integration_config: {
        ...existingIntegrationCfg,
        platformServices: sanitized,
      },
      updated_at: new Date().toISOString(),
    },
  ]);
  return sanitized;
}

async function readAllEdgeTenantSubscriptions(
  env: PagesEnv
): Promise<Record<string, EdgeTenantSubscriptionMeta>> {
  const out: Record<string, EdgeTenantSubscriptionMeta> = {};
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (saved.tenantSubscriptions && typeof saved.tenantSubscriptions === 'object') {
    for (const [key, val] of Object.entries(saved.tenantSubscriptions as Record<string, unknown>)) {
      if (val && typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        out[sanitizeTenantId(key)] = {
          serviceId: String(obj.serviceId || ''),
          serviceName: String(obj.serviceName || ''),
          plan: String(obj.plan || 'pro'),
          billingCycle: obj.billingCycle === 'yearly' ? 'yearly' : 'monthly',
          price: Math.max(0, Math.round(Number(obj.price) || 0)),
          subscribedAt: String(obj.subscribedAt || new Date().toISOString()),
          expiresAt: String(obj.expiresAt || '2027-12-31T00:00:00.000Z'),
        };
      }
    }
  }
  return out;
}

interface EdgePlatformBillingConfig {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  qrisImageUrl?: string;
  qrisNote?: string;
  whatsappContact?: string;
}

interface EdgeTenantSubscriptionOrder {
  id: string;
  invoiceCode: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  serviceId: string;
  serviceCode: string;
  serviceName: string;
  billingCycle: 'monthly' | 'yearly';
  amount: number;
  paymentMethod: 'transfer_bank' | 'qris' | 'virtual_account';
  paymentBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentNotes?: string;
  submittedByEmail?: string;
  submittedByName?: string;
  status: 'pending_payment' | 'waiting_confirmation' | 'confirmed' | 'rejected';
  createdAt: string;
  paidSubmittedAt?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  rejectionReason?: string;
  activatedExpiresAt?: string;
}

const DEFAULT_EDGE_PLATFORM_BILLING: EdgePlatformBillingConfig = {
  bankName: 'Bank BCA',
  accountNumber: '8800123456',
  accountHolder: 'PT Aura Atelier Platform',
  qrisNote:
    'Scan QRIS resmi Aura Atelier Platform atau transfer ke rekening tujuan dan cantumkan Kode Invoice pada berita transfer.',
  whatsappContact: '6281234567890',
};

async function readEdgePlatformBillingConfig(env: PagesEnv): Promise<EdgePlatformBillingConfig> {
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (saved.platformBilling && typeof saved.platformBilling === 'object') {
    const obj = saved.platformBilling as Record<string, unknown>;
    return {
      bankName: String(obj.bankName || DEFAULT_EDGE_PLATFORM_BILLING.bankName).trim().slice(0, 80),
      accountNumber: String(obj.accountNumber || DEFAULT_EDGE_PLATFORM_BILLING.accountNumber)
        .trim()
        .slice(0, 50),
      accountHolder: String(obj.accountHolder || DEFAULT_EDGE_PLATFORM_BILLING.accountHolder)
        .trim()
        .slice(0, 120),
      qrisImageUrl: sanitizeEdgeDisplayUrl(obj.qrisImageUrl),
      qrisNote: obj.qrisNote
        ? String(obj.qrisNote).trim().slice(0, 400)
        : DEFAULT_EDGE_PLATFORM_BILLING.qrisNote,
      whatsappContact: obj.whatsappContact
        ? normalizeServerPhone(String(obj.whatsappContact))
        : DEFAULT_EDGE_PLATFORM_BILLING.whatsappContact,
    };
  }
  return { ...DEFAULT_EDGE_PLATFORM_BILLING };
}

async function writeEdgePlatformBillingConfig(
  env: PagesEnv,
  input: Partial<EdgePlatformBillingConfig>
): Promise<EdgePlatformBillingConfig> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('Database Supabase belum terhubung di server.');
  }
  const current = await readEdgePlatformBillingConfig(env);
  const next: EdgePlatformBillingConfig = {
    bankName:
      input.bankName !== undefined
        ? String(input.bankName).trim().slice(0, 80) || DEFAULT_EDGE_PLATFORM_BILLING.bankName
        : current.bankName,
    accountNumber:
      input.accountNumber !== undefined
        ? String(input.accountNumber).trim().slice(0, 50) || DEFAULT_EDGE_PLATFORM_BILLING.accountNumber
        : current.accountNumber,
    accountHolder:
      input.accountHolder !== undefined
        ? String(input.accountHolder).trim().slice(0, 120) || DEFAULT_EDGE_PLATFORM_BILLING.accountHolder
        : current.accountHolder,
    qrisImageUrl:
      input.qrisImageUrl !== undefined
        ? String(input.qrisImageUrl).trim()
          ? sanitizeEdgeDisplayUrl(input.qrisImageUrl)
          : undefined
        : current.qrisImageUrl,
    qrisNote:
      input.qrisNote !== undefined ? String(input.qrisNote).trim().slice(0, 400) : current.qrisNote,
    whatsappContact:
      input.whatsappContact !== undefined
        ? normalizeServerPhone(String(input.whatsappContact))
        : current.whatsappContact,
  };

  const existingRows = await sbSelect(
    sb.url,
    sb.serviceKey,
    'mua_atelier_config',
    'id=eq.default&select=*'
  ).catch(() => []);
  const row = existingRows[0] || {};
  const existingIntegrationCfg =
    row.integration_config && typeof row.integration_config === 'object'
      ? (row.integration_config as Record<string, unknown>)
      : {};
  await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
    {
      id: 'default',
      tenant_id: 'default',
      profile:
        row.profile && typeof row.profile === 'object'
          ? row.profile
          : { atelierName: 'Aura Atelier Makeup' },
      homepage_config:
        row.homepage_config && typeof row.homepage_config === 'object' ? row.homepage_config : {},
      integration_config: {
        ...existingIntegrationCfg,
        platformBilling: next,
      },
      updated_at: new Date().toISOString(),
    },
  ]);
  return next;
}

async function readEdgeSubscriptionOrders(env: PagesEnv): Promise<EdgeTenantSubscriptionOrder[]> {
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (!Array.isArray(saved.subscriptionOrders)) return [];
  return saved.subscriptionOrders
    .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
    .map((o) => ({
      id: String(o.id || ''),
      invoiceCode: String(o.invoiceCode || ''),
      tenantId: sanitizeTenantId(o.tenantId),
      tenantName: String(o.tenantName || 'Studio MUA'),
      tenantSlug: sanitizeTenantId(o.tenantSlug || o.tenantId),
      serviceId: String(o.serviceId || ''),
      serviceCode: String(o.serviceCode || 'pro'),
      serviceName: String(o.serviceName || 'Paket Langganan'),
      billingCycle: (o.billingCycle === 'yearly' ? 'yearly' : 'monthly') as 'monthly' | 'yearly',
      amount: Math.max(0, Math.round(Number(o.amount) || 0)),
      paymentMethod: (
        o.paymentMethod === 'qris'
          ? 'qris'
          : o.paymentMethod === 'virtual_account'
          ? 'virtual_account'
          : 'transfer_bank'
      ) as 'transfer_bank' | 'qris' | 'virtual_account',
      paymentBankName: o.paymentBankName ? String(o.paymentBankName) : undefined,
      paymentSenderName: o.paymentSenderName ? String(o.paymentSenderName) : undefined,
      paymentReceiptUrl: o.paymentReceiptUrl ? String(o.paymentReceiptUrl) : undefined,
      paymentNotes: o.paymentNotes ? String(o.paymentNotes) : undefined,
      submittedByEmail: o.submittedByEmail ? String(o.submittedByEmail) : undefined,
      submittedByName: o.submittedByName ? String(o.submittedByName) : undefined,
      status: (
        o.status === 'waiting_confirmation' ||
        o.status === 'confirmed' ||
        o.status === 'rejected'
          ? o.status
          : 'pending_payment'
      ) as EdgeTenantSubscriptionOrder['status'],
      createdAt: String(o.createdAt || new Date().toISOString()),
      paidSubmittedAt: o.paidSubmittedAt ? String(o.paidSubmittedAt) : undefined,
      confirmedAt: o.confirmedAt ? String(o.confirmedAt) : undefined,
      confirmedBy: o.confirmedBy ? String(o.confirmedBy) : undefined,
      rejectionReason: o.rejectionReason ? String(o.rejectionReason) : undefined,
      activatedExpiresAt: o.activatedExpiresAt ? String(o.activatedExpiresAt) : undefined,
    }))
    .filter((o) => Boolean(o.id && o.invoiceCode));
}

async function persistEdgeSubscriptionOrders(
  env: PagesEnv,
  orders: EdgeTenantSubscriptionOrder[]
): Promise<EdgeTenantSubscriptionOrder[]> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('Database Supabase belum terhubung di server.');
  }
  const limited = orders.slice(0, 200);
  const existingRows = await sbSelect(
    sb.url,
    sb.serviceKey,
    'mua_atelier_config',
    'id=eq.default&select=*'
  ).catch(() => []);
  const row = existingRows[0] || {};
  const existingIntegrationCfg =
    row.integration_config && typeof row.integration_config === 'object'
      ? (row.integration_config as Record<string, unknown>)
      : {};
  await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
    {
      id: 'default',
      tenant_id: 'default',
      profile:
        row.profile && typeof row.profile === 'object'
          ? row.profile
          : { atelierName: 'Aura Atelier Makeup' },
      homepage_config:
        row.homepage_config && typeof row.homepage_config === 'object' ? row.homepage_config : {},
      integration_config: {
        ...existingIntegrationCfg,
        subscriptionOrders: limited,
      },
      updated_at: new Date().toISOString(),
    },
  ]);
  return limited;
}

function generateEdgeSubInvoiceCode(existing: EdgeTenantSubscriptionOrder[]): string {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `SUB-${ym}-`;
  let maxSeq = 0;
  for (const item of existing) {
    if (item.invoiceCode.startsWith(prefix)) {
      const seq = Number.parseInt(item.invoiceCode.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

async function subscribeEdgeTenantToService(
  env: PagesEnv,
  tenantId: string,
  serviceId: string
): Promise<{
  tenant: TenantServerRecord;
  subscription: EdgeTenantSubscriptionMeta;
}> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('Database Supabase belum terhubung di server.');
  }
  const tid = sanitizeTenantId(tenantId);
  const services = await readEdgePlatformServices(env);
  const chosen = services.find((s) => s.id === serviceId && s.isActive);
  if (!chosen) {
    throw new Error('Layanan langganan tidak ditemukan atau sedang nonaktif.');
  }

  const now = new Date();
  const expires = new Date(now);
  if (chosen.billingCycle === 'yearly') {
    expires.setFullYear(expires.getFullYear() + 1);
  } else {
    expires.setMonth(expires.getMonth() + 1);
  }

  const meta: EdgeTenantSubscriptionMeta = {
    serviceId: chosen.id,
    serviceName: chosen.name,
    plan: chosen.code || chosen.id,
    billingCycle: chosen.billingCycle,
    price: chosen.defaultPrice,
    subscribedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  };

  const existingRows = await sbSelect(
    sb.url,
    sb.serviceKey,
    'mua_atelier_config',
    'id=eq.default&select=*'
  ).catch(() => []);
  const row = existingRows[0] || {};
  const existingIntegrationCfg =
    row.integration_config && typeof row.integration_config === 'object'
      ? (row.integration_config as Record<string, unknown>)
      : {};
  const currentSubs =
    existingIntegrationCfg.tenantSubscriptions &&
    typeof existingIntegrationCfg.tenantSubscriptions === 'object'
      ? (existingIntegrationCfg.tenantSubscriptions as Record<string, unknown>)
      : {};

  await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
    {
      id: 'default',
      tenant_id: 'default',
      profile:
        row.profile && typeof row.profile === 'object'
          ? row.profile
          : { atelierName: 'Aura Atelier Makeup' },
      homepage_config:
        row.homepage_config && typeof row.homepage_config === 'object' ? row.homepage_config : {},
      integration_config: {
        ...existingIntegrationCfg,
        tenantSubscriptions: {
          ...currentSubs,
          [tid]: meta,
        },
      },
      updated_at: now.toISOString(),
    },
  ]);

  const tenants = await listTenantsFromEdgeDb(env);
  const target = tenants.find((t) => t.id === tid) || {
    ...DEFAULT_TENANT_RECORD,
    id: tid,
    slug: tid,
  };
  const updatedTenant: TenantServerRecord = {
    ...target,
    status: 'active',
    plan: chosen.code || chosen.id,
    updatedAt: now.toISOString(),
  };
  if (tenants.some((t) => t.id === tid)) {
    await sbUpsert(sb.url, sb.serviceKey, 'mua_tenants', [mapTenantRecordToRow(updatedTenant)]);
  }

  return { tenant: updatedTenant, subscription: meta };
}

async function writeIntegrationConfig(
  env: PagesEnv,
  patch: Partial<Omit<IntegrationRuntimeConfig, 'messageTemplates' | 'changelogs'>> & {
    messageTemplates?: Partial<MessageTemplatesMap>;
    changelogs?: EdgeChangelogEntry[];
    fonnteToken?: string;
    clearFonnteToken?: boolean;
  },
  tenantId = 'default'
): Promise<IntegrationRuntimeConfig> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset di Secrets Cloudflare Pages.');
  }
  const tid = sanitizeTenantId(tenantId);
  const current = await readIntegrationConfig(env, tid);
  const currentRaw = await readRawIntegrationState(env, tid);

  const nextAutoConfirm =
    patch.autoSendConfirmation !== undefined
      ? Boolean(patch.autoSendConfirmation)
      : current.autoSendConfirmation;
  const nextAutoH3 =
    patch.autoSendReminderH3 !== undefined
      ? Boolean(patch.autoSendReminderH3)
      : current.autoSendReminderH3;
  const nextAutoH1 =
    patch.autoSendReminderH1 !== undefined
      ? Boolean(patch.autoSendReminderH1)
      : current.autoSendReminderH1;

  const mergedTemplates = sanitizeMessageTemplatesMap(
    patch.messageTemplates !== undefined
      ? {
          ...(current.messageTemplates || {}),
          ...patch.messageTemplates,
        }
      : current.messageTemplates,
    {
      autoSendConfirmation: nextAutoConfirm,
      autoSendReminderH3: nextAutoH3,
      autoSendReminderH1: nextAutoH1,
    }
  );

  const finalAutoConfirm =
    patch.messageTemplates?.order_created !== undefined && patch.autoSendConfirmation === undefined
      ? mergedTemplates.order_created.enabled
      : nextAutoConfirm;
  const finalAutoH3 =
    patch.messageTemplates?.reminder_h3 !== undefined && patch.autoSendReminderH3 === undefined
      ? mergedTemplates.reminder_h3.enabled
      : nextAutoH3;
  const finalAutoH1 =
    patch.messageTemplates?.reminder_h1 !== undefined && patch.autoSendReminderH1 === undefined
      ? mergedTemplates.reminder_h1.enabled
      : nextAutoH1;

  let nextFonnteToken =
    typeof currentRaw.fonnteToken === 'string' ? currentRaw.fonnteToken.trim() : '';
  if (patch.clearFonnteToken) {
    nextFonnteToken = '';
  } else if (patch.fonnteToken !== undefined) {
    nextFonnteToken = patch.fonnteToken.trim().slice(0, 256);
  }

  const nextPersisted: Record<string, unknown> = {
    supabaseUrl: patch.supabaseUrl !== undefined ? patch.supabaseUrl.trim() : current.supabaseUrl,
    supabaseAnonKey:
      patch.supabaseAnonKey !== undefined ? patch.supabaseAnonKey.trim() : current.supabaseAnonKey,
    supabaseSyncEnabled:
      patch.supabaseSyncEnabled !== undefined
        ? Boolean(patch.supabaseSyncEnabled)
        : current.supabaseSyncEnabled,
    r2AccountId: patch.r2AccountId !== undefined ? patch.r2AccountId.trim() : current.r2AccountId,
    r2BucketName:
      patch.r2BucketName !== undefined ? patch.r2BucketName.trim() : current.r2BucketName,
    r2PublicDomain:
      patch.r2PublicDomain !== undefined ? patch.r2PublicDomain.trim() : current.r2PublicDomain,
    autoSendConfirmation: finalAutoConfirm,
    autoSendReminderH3: finalAutoH3,
    autoSendReminderH1: finalAutoH1,
    messageTemplates: mergedTemplates,
    changelogs:
      patch.changelogs !== undefined
        ? sanitizeEdgeChangelogs(patch.changelogs)
        : sanitizeEdgeChangelogs(current.changelogs),
    fonnteToken: nextFonnteToken,
  };

  const existing = await sbSelect(
    sb.url,
    sb.serviceKey,
    'mua_atelier_config',
    `id=eq.${encodeURIComponent(tid)}&select=*`
  ).catch(() => []);
  const row = existing[0] || {};
  const existingIntegrationCfg =
    row.integration_config && typeof row.integration_config === 'object'
      ? (row.integration_config as Record<string, unknown>)
      : {};

  await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
    {
      id: tid,
      tenant_id: tid,
      profile: row.profile || {},
      homepage_config: row.homepage_config || {},
      integration_config: {
        ...existingIntegrationCfg,
        ...nextPersisted,
      },
      updated_at: new Date().toISOString(),
    },
  ]);

  return readIntegrationConfig(env, tid);
}

// --- SUPABASE SYNC ---

async function pushPayloadToSupabase(
  safeUrl: string,
  serviceKey: string,
  payload: Record<string, unknown>,
  tenantId = 'default'
): Promise<Record<string, number>> {
  const tid = sanitizeTenantId(tenantId);
  const counts: Record<string, number> = {};
  if (Array.isArray(payload.packages)) {
    const rows = payload.packages.map((p) => mapPackageToRow(p as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, serviceKey, 'mua_packages', rows, 'id', tid);
    counts.packages = rows.length;
  }
  if (Array.isArray(payload.bookings)) {
    const rows = payload.bookings.map((b) => mapBookingToRow(b as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, serviceKey, 'mua_bookings', rows, 'id', tid);
    counts.bookings = rows.length;
  }
  if (Array.isArray(payload.portfolio)) {
    const rows = payload.portfolio.map((p) => mapPortfolioToRow(p as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, serviceKey, 'mua_portfolio', rows, 'id', tid);
    counts.portfolio = rows.length;
  }
  if (Array.isArray(payload.reviews)) {
    const rows = payload.reviews.map((r) => mapReviewToRow(r as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, serviceKey, 'mua_reviews', rows, 'id', tid);
    counts.reviews = rows.length;
  }
  if (Array.isArray(payload.schedule)) {
    const rows = payload.schedule.map((s) => mapScheduleToRow(s as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, serviceKey, 'mua_schedule_blocks', rows, 'tenant_id,date', tid, 'date');
    counts.schedule = rows.length;
  }
  if (Array.isArray(payload.cashAccounts)) {
    const rows = payload.cashAccounts.map((a) =>
      mapCashAccountToRow(a as Record<string, unknown>, tid)
    );
    await syncSupabaseTable(safeUrl, serviceKey, 'mua_cash_accounts', rows, 'id', tid);
    counts.cashAccounts = rows.length;
  }
  if (Array.isArray(payload.paymentTransactions)) {
    const rows = payload.paymentTransactions.map((t) =>
      mapTxToRow(t as Record<string, unknown>, tid)
    );
    await syncSupabaseTable(safeUrl, serviceKey, 'mua_payment_transactions', rows, 'id', tid);
    counts.paymentTransactions = rows.length;
  }

  const shouldSyncConfig = Boolean(
    payload.profile ||
      payload.homepageConfig ||
      Array.isArray(payload.promotions) ||
      Array.isArray(payload.serviceCategories) ||
      Array.isArray(payload.eventTypes) ||
      Array.isArray(payload.expenses)
  );

  if (shouldSyncConfig) {
    const existing = await sbSelect(
      safeUrl,
      serviceKey,
      'mua_atelier_config',
      `id=eq.${encodeURIComponent(tid)}&select=*`
    ).catch(() => []);
    const row = existing[0] || {};
    const existingIntegrationCfg =
      row.integration_config && typeof row.integration_config === 'object'
        ? (row.integration_config as Record<string, unknown>)
        : {};
    const existingMeta =
      existingIntegrationCfg.catalogMeta && typeof existingIntegrationCfg.catalogMeta === 'object'
        ? (existingIntegrationCfg.catalogMeta as Record<string, unknown>)
        : {};

    const nextCatalogMeta: Record<string, unknown> = { ...existingMeta };
    if (Array.isArray(payload.promotions)) {
      nextCatalogMeta.promotions = payload.promotions;
    }
    if (Array.isArray(payload.serviceCategories)) {
      nextCatalogMeta.serviceCategories = payload.serviceCategories;
    }
    if (Array.isArray(payload.eventTypes)) {
      nextCatalogMeta.eventTypes = payload.eventTypes;
    }
    if (Array.isArray(payload.expenses)) {
      nextCatalogMeta.expenses = payload.expenses;
      counts.expenses = payload.expenses.length;
    }

    await sbUpsert(safeUrl, serviceKey, 'mua_atelier_config', [
      {
        id: tid,
        tenant_id: tid,
        profile: payload.profile || row.profile || {},
        homepage_config: payload.homepageConfig || row.homepage_config || {},
        integration_config: {
          ...existingIntegrationCfg,
          catalogMeta: nextCatalogMeta,
        },
        updated_at: new Date().toISOString(),
      },
    ]);
    counts.config = 1;
  }
  return counts;
}

async function pullAllFromSupabase(safeUrl: string, serviceKey: string, tenantId = 'default') {
  const tid = sanitizeTenantId(tenantId);
  const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
  const [pkgRows, bookingRows, portRows, reviewRows, scheduleRows, cashRows, txRows, configRows] =
    await Promise.all([
      sbSelect(safeUrl, serviceKey, 'mua_packages', tenantFilter),
      sbSelect(safeUrl, serviceKey, 'mua_bookings', tenantFilter),
      sbSelect(safeUrl, serviceKey, 'mua_portfolio', tenantFilter),
      sbSelect(safeUrl, serviceKey, 'mua_reviews', tenantFilter),
      sbSelect(safeUrl, serviceKey, 'mua_schedule_blocks', tenantFilter),
      sbSelect(safeUrl, serviceKey, 'mua_cash_accounts', tenantFilter),
      sbSelect(safeUrl, serviceKey, 'mua_payment_transactions', tenantFilter),
      sbSelect(
        safeUrl,
        serviceKey,
        'mua_atelier_config',
        `id=eq.${encodeURIComponent(tid)}&select=*`
      ),
    ]);

  const configRow = configRows[0];
  const integrationCfg =
    configRow?.integration_config && typeof configRow.integration_config === 'object'
      ? (configRow.integration_config as Record<string, unknown>)
      : undefined;
  const catalogMeta =
    integrationCfg?.catalogMeta && typeof integrationCfg.catalogMeta === 'object'
      ? (integrationCfg.catalogMeta as Record<string, unknown>)
      : undefined;

  return {
    packages: pkgRows.map(mapRowToPackage),
    bookings: bookingRows.map(mapRowToBooking),
    portfolio: portRows.map(mapRowToPortfolio),
    reviews: reviewRows.map(mapRowToReview),
    schedule: scheduleRows.map(mapRowToSchedule),
    cashAccounts: cashRows.map(mapRowToCashAccount),
    paymentTransactions: txRows.map(mapRowToTx),
    profile:
      configRow?.profile && Object.keys(configRow.profile as Record<string, unknown>).length > 0
        ? (configRow.profile as Record<string, unknown>)
        : undefined,
    homepageConfig:
      configRow?.homepage_config &&
      Object.keys(configRow.homepage_config as Record<string, unknown>).length > 0
        ? (configRow.homepage_config as Record<string, unknown>)
        : undefined,
    promotions: Array.isArray(catalogMeta?.promotions) ? catalogMeta.promotions : [],
    serviceCategories: Array.isArray(catalogMeta?.serviceCategories)
      ? catalogMeta.serviceCategories
      : [],
    eventTypes: Array.isArray(catalogMeta?.eventTypes) ? catalogMeta.eventTypes : [],
    expenses: Array.isArray(catalogMeta?.expenses) ? catalogMeta.expenses : [],
    updatedAt:
      typeof configRow?.updated_at === 'string'
        ? configRow.updated_at
        : new Date().toISOString(),
  };
}

// --- WEB CRYPTO AWS SIGV4 FOR R2 S3 FALLBACK ---

async function sha256HexWeb(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? textEncoder.encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', toArrayBuffer(bytes));
  return bytesToHex(new Uint8Array(hash));
}

async function hmacSha256Web(key: Uint8Array | string, data: string): Promise<Uint8Array> {
  const keyBytes = typeof key === 'string' ? textEncoder.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, toArrayBuffer(textEncoder.encode(data)));
  return new Uint8Array(sig);
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

async function executeR2SignedRequest(params: {
  method: 'GET' | 'PUT' | 'DELETE';
  accountId: string;
  bucketName: string;
  objectKey?: string;
  queryParams?: Record<string, string>;
  accessKeyId: string;
  secretAccessKey: string;
  contentType?: string;
  bodyBytes?: Uint8Array;
}) {
  const host = `${params.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = (params.objectKey || '').replace(/^\/+/, '');
  const encodedKeyPath = cleanKey
    ? '/' + cleanKey.split('/').map(encodeRfc3986).join('/')
    : '';
  const canonicalUri = `/${encodeRfc3986(params.bucketName)}${encodedKeyPath}`;

  const sortedQueryKeys = Object.keys(params.queryParams || {}).sort();
  const canonicalQuery = sortedQueryKeys
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(params.queryParams![k])}`)
    .join('&');

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payload = params.bodyBytes || new Uint8Array(0);
  const payloadHash = await sha256HexWeb(payload);

  const headerEntries: Array<[string, string]> = [
    ['host', host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
  ];
  if (params.contentType) {
    headerEntries.push(['content-type', params.contentType]);
  }
  headerEntries.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headerEntries.map(([k]) => k).join(';');
  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256HexWeb(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256Web(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256Web(kDate, 'auto');
  const kService = await hmacSha256Web(kRegion, 's3');
  const kSigning = await hmacSha256Web(kService, 'aws4_request');
  const signature = bytesToHex(await hmacSha256Web(kSigning, stringToSign));

  const authorization = `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const requestUrl = `https://${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;

  const fetchHeaders: Record<string, string> = {
    Authorization: authorization,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    fetchHeaders['Content-Type'] = params.contentType;
  }

  const response = await fetch(requestUrl, {
    method: params.method,
    headers: fetchHeaders,
    body: params.method === 'PUT' ? toArrayBuffer(payload) : undefined,
  });

  const buf = await response.arrayBuffer();
  return {
    status: response.status,
    ok: response.ok,
    bodyBuffer: buf,
    contentType: response.headers.get('content-type') || 'application/octet-stream',
  };
}

// --- FONNTE EDGE HELPERS (PER-TENANT TOKEN WITH PROVIDER FALLBACK) ---

async function testFonnteEdgeDevice(env: PagesEnv, tenantId = 'default') {
  const { token, source } = await resolveEffectiveFonnteToken(env, tenantId);
  if (!token) {
    return {
      status: false,
      source,
      message:
        'Token Fonnte belum diatur oleh studio maupun penyedia platform. Masukkan Token Fonnte Studio atau atur FONNTE_API_TOKEN di Secrets Cloudflare Pages.',
    };
  }
  const sourceLabel = source === 'tenant' ? 'Token Studio' : 'Token Default Penyedia';
  try {
    const res = await fetch('https://api.fonnte.com/device', {
      method: 'POST',
      headers: { Authorization: token },
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (data?.status) {
      return {
        status: true,
        source,
        message: `Terhubung (${sourceLabel}): ${String(data.device || 'WhatsApp Device Aktif')} (Paket: ${String(data.package || 'Aktif')})`,
        device: String(data.device || ''),
      };
    }
    return {
      status: false,
      source,
      message: String(
        data?.reason ||
          data?.message ||
          `Token Fonnte (${sourceLabel}) tidak valid atau perangkat WhatsApp belum scan QR.`
      ),
    };
  } catch {
    return { status: false, source, message: 'Gagal menghubungi server Fonnte.' };
  }
}

async function sendFonnteEdgeMessage(
  env: PagesEnv,
  targetPhone: string,
  message: string,
  tenantId = 'default'
) {
  const { token, source } = await resolveEffectiveFonnteToken(env, tenantId);
  if (!token) {
    return {
      status: false,
      source,
      message:
        'Token Fonnte studio maupun default penyedia belum aktif. Gunakan tombol WhatsApp Langsung.',
    };
  }
  const normalized = normalizeServerPhone(targetPhone);
  if (normalized.length < 9 || normalized.length > 16) {
    return { status: false, source, message: 'Nomor WhatsApp tujuan tidak valid.' };
  }
  try {
    const formData = new FormData();
    formData.append('target', normalized);
    formData.append('message', String(message || '').slice(0, 4000));
    formData.append('countryCode', '62');
    const res = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      headers: { Authorization: token },
      body: formData,
    });
    const data = (await res.json()) as Record<string, unknown>;
    return {
      status: Boolean(data?.status),
      source,
      message: String(
        data?.message ||
          (data?.status
            ? `Pesan berhasil dikirim via Fonnte (${source === 'tenant' ? 'Token Studio' : 'Default Penyedia'}).`
            : 'Gagal mengirim pesan melalui Fonnte.')
      ),
      id: Array.isArray(data?.id) ? (data.id as string[]) : undefined,
    };
  } catch (err: unknown) {
    return {
      status: false,
      source,
      message: err instanceof Error ? err.message : 'Gagal menghubungi Fonnte.',
    };
  }
}

function renderOrderCreatedEdgeMessage(
  templateContent: string,
  booking: Record<string, unknown>,
  profile: Record<string, unknown>,
  originUrl: string
): string {
  const total = Number(booking.totalPrice || 0);
  const dpPaid = Number(booking.dpPaid || 0);
  const remaining = Math.max(0, total - dpPaid);
  const soCode = String(booking.soCode || booking.bookingCode || 'SO-001');
  const formatRp = (n: number) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(n);
  const trackingCode = encodeURIComponent(soCode);
  const trackingLink = originUrl ? `${originUrl.replace(/\/$/, '')}/#pesanan/${trackingCode}` : `#pesanan/${trackingCode}`;

  const replacements: Record<string, string> = {
    '{clientName}': String(booking.clientName || 'Kak Client'),
    '{soCode}': soCode,
    '{blCode}': String(booking.blCode || booking.bookingCode || 'BL-001'),
    '{inCode}': String(booking.inCode || soCode),
    '{bookingCode}': String(booking.bookingCode || soCode),
    '{serviceName}': String(booking.serviceName || 'Paket Studio'),
    '{eventDate}': String(booking.eventDate || '-'),
    '{eventTime}': String(booking.eventTime || '06:00'),
    '{eventLocation}': String(booking.eventLocation || 'Lokasi Acara'),
    '{totalPrice}': formatRp(total),
    '{dpPaid}': formatRp(dpPaid),
    '{remainingPayment}': formatRp(remaining),
    '{lastPaidAmount}': formatRp(dpPaid),
    '{overdueDays}': '0',
    '{atelierName}': String(profile.atelierName || 'Aura Atelier'),
    '{artistName}': String(profile.artistName || 'Tim Studio'),
    '{whatsappNumber}': String(profile.whatsappNumber || '6281234567890'),
    '{orderTrackingLink}': trackingLink,
  };

  let out = templateContent;
  for (const [token, val] of Object.entries(replacements)) {
    out = out.split(token).join(val);
  }
  return out;
}

// --- AUTH HELPERS ---

async function ensureInitialSuperAdmin(env: PagesEnv, safeUrl: string, serviceKey: string) {
  const users = (await sbSelect(safeUrl, serviceKey, 'mua_users')) as unknown as StoredUser[];
  const superEmail = String(env.SUPER_ADMIN_EMAIL || '64.iklas@gmail.com')
    .trim()
    .toLowerCase();
  const superPassword = String(env.SUPER_ADMIN_PASSWORD || '').trim();

  const existing = users.find((u) => u.email.toLowerCase() === superEmail);
  if (!existing && !users.some((u) => u.role === 'Super Admin') && superPassword) {
    const newAdmin: StoredUser = {
      id: 'user-super-admin-1',
      tenant_id: 'default',
      username: 'iklas',
      email: superEmail,
      name: 'Iklas (Super Admin)',
      role: 'Super Admin',
      password_hash: await hashPassword(superPassword),
      created_at: new Date().toISOString(),
    };
    await sbUpsert(safeUrl, serviceKey, 'mua_users', [newAdmin]);
    return [newAdmin, ...users];
  }
  return users;
}

async function resolveAuthUser(
  request: Request,
  env: PagesEnv,
  url: URL
): Promise<{
  user: StoredUser | null;
  token?: string;
  resolvedTenant?: TenantServerRecord;
  effectiveTenantId?: string;
  errorStatus?: number;
  errorMessage?: string;
}> {
  const secret = getAuthSecret(env);
  if (!secret) {
    return {
      user: null,
      errorStatus: 500,
      errorMessage: 'AUTH_SECRET belum dikonfigurasi di Secrets Cloudflare Pages (minimal 16 karakter).',
    };
  }
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    return {
      user: null,
      errorStatus: 500,
      errorMessage: 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset di Secrets Cloudflare Pages.',
    };
  }

  const { token, viaCookie } = extractTokenFromEdgeRequest(request);
  if (!token) {
    return {
      user: null,
      errorStatus: 401,
      errorMessage: 'Sesi login tidak ditemukan atau telah kedaluwarsa.',
    };
  }
  if (viaCookie && !hasValidCookieCsrf(request, url)) {
    return {
      user: null,
      errorStatus: 403,
      errorMessage: 'Permintaan lintas-situs tidak diizinkan.',
    };
  }

  const payload = await verifyAuthToken(token, secret);
  if (!payload) {
    return {
      user: null,
      errorStatus: 401,
      errorMessage: 'Token sesi tidak valid atau sudah kedaluwarsa.',
    };
  }
  const rows = (await sbSelect(
    sb.url,
    sb.serviceKey,
    'mua_users',
    `id=eq.${encodeURIComponent(payload.sub)}&select=*`
  )) as unknown as StoredUser[];
  if (!rows[0]) {
    return {
      user: null,
      errorStatus: 401,
      errorMessage: 'Akun pengguna tidak lagi terdaftar.',
    };
  }
  const user = rows[0];
  const { effectiveTenant, effectiveTenantId } = await resolveEffectiveTenantEdge(
    request,
    env,
    url,
    user
  );
  if (user.role !== 'Super Admin' && effectiveTenant.status === 'suspended') {
    return {
      user: null,
      errorStatus: 403,
      errorMessage: 'Studio ini sedang dinonaktifkan sementara oleh pengelola platform.',
    };
  }
  return {
    user,
    token,
    resolvedTenant: effectiveTenant,
    effectiveTenantId,
  };
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// --- MAIN CLOUDFLARE PAGES HANDLER ---

export async function onRequest(context: EventContextLike): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const subPath = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  const method = request.method.toUpperCase();
  const isHttps = isHttpsEdgeRequest(request, url);

  try {
    // 1. AUTH ROUTES
    if (subPath === 'auth/login' && method === 'POST') {
      const secret = getAuthSecret(env);
      const sb = getSupabaseServerCreds(env);
      if (!secret || !sb) {
        return jsonResponse(
          {
            error:
              'Konfigurasi server Cloudflare Pages belum lengkap (wajib AUTH_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY di Environment Secrets).',
          },
          500
        );
      }

      const body = await parseJsonBody(request);
      const identifier = String(body.identifier || body.email || body.username || '')
        .trim()
        .toLowerCase();
      const password = String(body.password || '');

      if (!identifier || !password) {
        return jsonResponse({ error: 'Username/Email dan password wajib diisi.' }, 400);
      }

      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      const users = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);
      const user =
        users.find(
          (u) =>
            u.role === 'Super Admin' &&
            (u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier)
        ) ||
        users.find(
          (u) =>
            sanitizeTenantId(u.tenant_id) === domainTenant.id &&
            (u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier)
        );

      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return jsonResponse({ error: 'Username/Email atau password salah.' }, 401);
      }

      if (user.role !== 'Super Admin') {
        const tenants = await listTenantsFromEdgeDb(env);
        const userTenant = tenants.find((t) => t.id === sanitizeTenantId(user.tenant_id));
        if (userTenant && userTenant.status === 'suspended') {
          return jsonResponse(
            { error: 'Studio ini sedang dinonaktifkan sementara oleh pengelola platform.' },
            403
          );
        }
      }

      const token = await createAuthToken(user, secret);
      return jsonResponse(
        { token, user: sanitizeUser(user) },
        200,
        {
          'Set-Cookie': buildSessionCookieHeader(
            token,
            isHttps,
            Math.floor(TOKEN_TTL_MS / 1000)
          ),
        }
      );
    }

    if (subPath === 'auth/register' && method === 'POST') {
      const secret = getAuthSecret(env);
      const sb = getSupabaseServerCreds(env);
      if (!secret || !sb) {
        return jsonResponse({ error: 'Konfigurasi server belum lengkap.' }, 500);
      }

      const body = await parseJsonBody(request);
      const name = String(body.name || '').trim();
      const username = normalizeUsername(String(body.username || ''));
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (name.length < 2) return jsonResponse({ error: 'Nama lengkap minimal 2 karakter.' }, 400);
      if (!isValidUsername(username)) {
        return jsonResponse({ error: 'Format username tidak valid (minimal 3 karakter).' }, 400);
      }
      if (!isValidEmail(email)) return jsonResponse({ error: 'Format email tidak valid.' }, 400);
      if (password.length < 6) {
        return jsonResponse({ error: 'Password minimal 6 karakter.' }, 400);
      }

      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse(
          { error: 'Pendaftaran pada studio ini sedang dinonaktifkan sementara.' },
          403
        );
      }

      const allUsers = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);
      const tenantUsers = allUsers.filter((u) => sanitizeTenantId(u.tenant_id) === domainTenant.id);
      if (tenantUsers.some((u) => u.email.toLowerCase() === email)) {
        return jsonResponse({ error: 'Email tersebut sudah terdaftar.' }, 409);
      }
      if (tenantUsers.some((u) => u.username.toLowerCase() === username)) {
        return jsonResponse({ error: 'Username tersebut sudah digunakan.' }, 409);
      }

      const newUser: StoredUser = {
        id: `user-${crypto.randomUUID()}`,
        tenant_id: domainTenant.id,
        username,
        email,
        name,
        role: 'Client',
        password_hash: await hashPassword(password),
        created_at: new Date().toISOString(),
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [newUser]);
      const token = await createAuthToken(newUser, secret);
      return jsonResponse(
        { token, user: sanitizeUser(newUser) },
        201,
        {
          'Set-Cookie': buildSessionCookieHeader(
            token,
            isHttps,
            Math.floor(TOKEN_TTL_MS / 1000)
          ),
        }
      );
    }

    if (subPath === 'auth/logout' && method === 'POST') {
      return jsonResponse(
        { ok: true },
        200,
        { 'Set-Cookie': buildSessionCookieHeader('', isHttps, 0) }
      );
    }

    if (subPath === 'auth/me' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      return jsonResponse({ user: sanitizeUser(auth.user), token: auth.token });
    }

    if (subPath === 'auth/change-password' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      const sb = getSupabaseServerCreds(env)!;
      const body = await parseJsonBody(request);
      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');
      if (!currentPassword || !newPassword) {
        return jsonResponse({ error: 'Password lama dan password baru wajib diisi.' }, 400);
      }
      if (newPassword.length < 6) {
        return jsonResponse({ error: 'Password baru minimal 6 karakter.' }, 400);
      }
      if (!(await verifyPassword(currentPassword, auth.user.password_hash))) {
        return jsonResponse({ error: 'Password saat ini tidak sesuai.' }, 401);
      }
      const nextHash = await hashPassword(newPassword);
      await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [
        { ...auth.user, password_hash: nextHash },
      ]);
      return jsonResponse({ ok: true, message: 'Password berhasil diperbarui.' });
    }

    if (subPath === 'auth/profile' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      const sb = getSupabaseServerCreds(env)!;
      const body = await parseJsonBody(request);

      if (
        body.username !== undefined &&
        normalizeUsername(String(body.username)) !== auth.user.username
      ) {
        return jsonResponse({ error: 'Username tidak diperbolehkan untuk diganti.' }, 403);
      }
      if (
        body.email !== undefined &&
        String(body.email).trim().toLowerCase() !== auth.user.email.toLowerCase()
      ) {
        return jsonResponse({ error: 'Email tidak diperbolehkan untuk diganti.' }, 403);
      }

      const updated: StoredUser = { ...auth.user };
      if (body.name !== undefined) {
        const name = String(body.name).trim();
        if (name.length < 2) {
          return jsonResponse({ error: 'Nama minimal 2 karakter.' }, 400);
        }
        updated.name = name;
      }

      if (body.whatsapp !== undefined) {
        const whatsappRaw = String(body.whatsapp).trim();
        if (whatsappRaw.length > 0) {
          const cleaned = whatsappRaw.replace(/[\s\-()]/g, '');
          if (!/^\+?[0-9]{8,16}$/.test(cleaned)) {
            return jsonResponse(
              { error: 'Format nomor WhatsApp tidak valid (gunakan 8-16 digit angka).' },
              400
            );
          }
          updated.whatsapp = cleaned;
        } else {
          updated.whatsapp = '';
        }
      }

      if (body.avatar !== undefined) {
        const trimmedAvatar = String(body.avatar).trim();
        if (trimmedAvatar.length === 0) {
          updated.avatar = '';
        } else {
          const safeAvatar = sanitizeEdgeDisplayUrl(trimmedAvatar);
          if (!safeAvatar) {
            return jsonResponse(
              {
                error:
                  'URL foto profil tidak valid. Gunakan HTTPS/HTTP atau gambar PNG/JPG/WebP/GIF.',
              },
              400
            );
          }
          updated.avatar = safeAvatar;
        }
      }

      await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [updated]);
      return jsonResponse({
        ok: true,
        user: sanitizeUser(updated),
        message: 'Profil berhasil diperbarui.',
      });
    }

    // 2. USER & ROLE MANAGEMENT (scoped by effectiveTenantId)
    if (subPath === 'users' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' }, 403);
      }
      const sb = getSupabaseServerCreds(env)!;
      const tid = auth.effectiveTenantId || 'default';
      const allUsers = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);
      const filtered = allUsers.filter((u) => sanitizeTenantId(u.tenant_id) === tid);
      return jsonResponse({ users: filtered.map(sanitizeUser) });
    }

    if (subPath === 'users' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env)!;
      const tid = auth.effectiveTenantId || sanitizeTenantId(auth.user.tenant_id);
      const body = await parseJsonBody(request);
      const name = String(body.name || '').trim();
      const username = normalizeUsername(String(body.username || ''));
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const role = body.role as UserRole;

      if (!VALID_ROLES.includes(role)) return jsonResponse({ error: 'Role tidak valid.' }, 400);
      if (auth.user.role === 'Owner' && (role === 'Super Admin' || role === 'Owner')) {
        return jsonResponse(
          { error: 'Role Owner hanya dapat membuat akun Admin atau Client.' },
          403
        );
      }
      if (name.length < 2) return jsonResponse({ error: 'Nama lengkap minimal 2 karakter.' }, 400);
      if (!isValidUsername(username)) return jsonResponse({ error: 'Format username tidak valid.' }, 400);
      if (!isValidEmail(email)) return jsonResponse({ error: 'Format email tidak valid.' }, 400);
      if (password.length < 6) return jsonResponse({ error: 'Password minimal 6 karakter.' }, 400);

      const allUsers = (await sbSelect(sb.url, sb.serviceKey, 'mua_users')) as unknown as StoredUser[];
      const tenantUsers = allUsers.filter((u) => sanitizeTenantId(u.tenant_id) === tid);
      if (tenantUsers.some((u) => u.email.toLowerCase() === email)) {
        return jsonResponse({ error: 'Email tersebut sudah terdaftar di studio ini.' }, 409);
      }
      if (tenantUsers.some((u) => u.username.toLowerCase() === username)) {
        return jsonResponse({ error: 'Username tersebut sudah digunakan di studio ini.' }, 409);
      }

      const newUser: StoredUser = {
        id: `user-${crypto.randomUUID()}`,
        tenant_id: role === 'Super Admin' ? 'default' : tid,
        username,
        email,
        name,
        role,
        password_hash: await hashPassword(password),
        created_at: new Date().toISOString(),
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [newUser]);
      return jsonResponse({ user: sanitizeUser(newUser) }, 201);
    }

    if (subPath.startsWith('users/') && (method === 'PATCH' || method === 'DELETE')) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const tid = auth.effectiveTenantId || sanitizeTenantId(auth.user.tenant_id);
      const targetId = decodeURIComponent(subPath.slice('users/'.length));
      const sb = getSupabaseServerCreds(env)!;
      const allUsers = (await sbSelect(sb.url, sb.serviceKey, 'mua_users')) as unknown as StoredUser[];
      const target = allUsers.find(
        (u) =>
          u.id === targetId &&
          (auth.user!.role === 'Super Admin' || sanitizeTenantId(u.tenant_id) === tid)
      );
      if (!target) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);

      const targetTid = sanitizeTenantId(target.tenant_id);
      const tenantUsers = allUsers.filter((u) => sanitizeTenantId(u.tenant_id) === targetTid);

      if (
        auth.user.role === 'Owner' &&
        (target.role === 'Super Admin' || target.role === 'Owner')
      ) {
        return jsonResponse(
          { error: 'Owner tidak diizinkan mengubah atau menghapus Super Admin / Owner.' },
          403
        );
      }

      if (method === 'DELETE') {
        if (target.id === auth.user.id) {
          return jsonResponse({ error: 'Anda tidak dapat menghapus akun Anda sendiri.' }, 400);
        }
        if (
          target.role === 'Super Admin' &&
          allUsers.filter((u) => u.role === 'Super Admin').length <= 1
        ) {
          return jsonResponse({ error: 'Tidak dapat menghapus Super Admin terakhir.' }, 400);
        }
        await sbDeleteById(sb.url, sb.serviceKey, 'mua_users', target.id);
        return jsonResponse({ ok: true });
      }

      const body = await parseJsonBody(request);
      const updated: StoredUser = { ...target };

      if (body.role !== undefined) {
        const nextRole = body.role as UserRole;
        if (!VALID_ROLES.includes(nextRole)) return jsonResponse({ error: 'Role tidak valid.' }, 400);
        if (auth.user.role === 'Owner' && (nextRole === 'Super Admin' || nextRole === 'Owner')) {
          return jsonResponse({ error: 'Owner tidak dapat menetapkan role tersebut.' }, 403);
        }
        if (target.id === auth.user.id && nextRole !== auth.user.role) {
          return jsonResponse({ error: 'Tidak dapat menurunkan role akun Anda sendiri.' }, 400);
        }
        if (
          target.role === 'Super Admin' &&
          nextRole !== 'Super Admin' &&
          allUsers.filter((u) => u.role === 'Super Admin').length <= 1
        ) {
          return jsonResponse({ error: 'Harus selalu ada minimal satu akun Super Admin.' }, 400);
        }
        updated.role = nextRole;
      }

      if (body.name !== undefined) {
        const name = String(body.name).trim();
        if (name.length < 2) return jsonResponse({ error: 'Nama minimal 2 karakter.' }, 400);
        updated.name = name;
      }
      if (body.username !== undefined) {
        const username = normalizeUsername(String(body.username));
        if (!isValidUsername(username)) {
          return jsonResponse({ error: 'Format username tidak valid.' }, 400);
        }
        if (tenantUsers.some((u) => u.id !== target.id && u.username.toLowerCase() === username)) {
          return jsonResponse({ error: 'Username sudah digunakan akun lain.' }, 409);
        }
        updated.username = username;
      }
      if (body.email !== undefined) {
        const email = String(body.email).trim().toLowerCase();
        if (!isValidEmail(email)) return jsonResponse({ error: 'Format email tidak valid.' }, 400);
        if (tenantUsers.some((u) => u.id !== target.id && u.email.toLowerCase() === email)) {
          return jsonResponse({ error: 'Email sudah digunakan akun lain.' }, 409);
        }
        updated.email = email;
      }
      if (body.password !== undefined && String(body.password).length > 0) {
        const pw = String(body.password);
        if (pw.length < 6) return jsonResponse({ error: 'Password baru minimal 6 karakter.' }, 400);
        updated.password_hash = await hashPassword(pw);
      }
      if (body.avatar !== undefined) {
        const trimmedAvatar = String(body.avatar).trim();
        if (trimmedAvatar.length === 0) {
          updated.avatar = '';
        } else {
          const safeAvatar = sanitizeEdgeDisplayUrl(trimmedAvatar);
          if (!safeAvatar) {
            return jsonResponse(
              {
                error:
                  'URL foto profil tidak valid. Gunakan HTTPS/HTTP atau gambar PNG/JPG/WebP/GIF.',
              },
              400
            );
          }
          updated.avatar = safeAvatar;
        }
      }

      await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [updated]);
      return jsonResponse({ user: sanitizeUser(updated) });
    }

    // 2B. TENANT & MULTI-DOMAIN MANAGEMENT ROUTES
    if (subPath === 'tenant/resolve' && method === 'GET') {
      try {
        const tenant = await resolveDomainTenantEdge(request, env, url);
        return jsonResponse({ tenant: toPublicTenantSummary(tenant) });
      } catch {
        return jsonResponse({ tenant: toPublicTenantSummary(DEFAULT_TENANT_RECORD) });
      }
    }

    if (subPath === 'tenants' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat mengelola daftar tenant.' }, 403);
      }
      const [tenants, subMeta] = await Promise.all([
        listTenantsFromEdgeDb(env),
        readAllEdgeTenantSubscriptions(env),
      ]);
      const enriched = tenants.map((t) => {
        const m = subMeta[t.id];
        return m ? { ...t, plan: m.plan || t.plan, subscriptionExpiresAt: m.expiresAt } : t;
      });
      return jsonResponse({ tenants: enriched });
    }

    if (subPath === 'tenants' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat membuat tenant baru.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database Supabase belum terhubung di server.' }, 503);

      const body = await parseJsonBody(request);
      const name = String(body.name || '').trim().slice(0, 120);
      const rawSlug = String(body.slug || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);

      if (name.length < 2) {
        return jsonResponse({ error: 'Nama studio tenant minimal 2 karakter.' }, 400);
      }
      if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(rawSlug) || rawSlug === 'default') {
        return jsonResponse(
          { error: 'Slug tenant harus 2-48 karakter huruf kecil/angka/tanda hubung dan bukan "default".' },
          400
        );
      }

      const domains = normalizeDomainsList(body.domains);
      const primaryDomainInput = body.primaryDomain
        ? normalizeDomainHost(String(body.primaryDomain))
        : '';
      if (body.primaryDomain && !primaryDomainInput) {
        return jsonResponse(
          { error: 'Format primary domain tidak valid (contoh: studioanda.com).' },
          400
        );
      }
      if (primaryDomainInput && !domains.includes(primaryDomainInput)) {
        domains.unshift(primaryDomainInput);
      }

      const requestedTenantCode =
        body.tenantCode !== undefined ? normalizeEdgeTenantCode(body.tenantCode) : '';
      if (
        body.tenantCode !== undefined &&
        String(body.tenantCode).trim() !== '' &&
        !/^[A-Z0-9]{2,6}$/.test(requestedTenantCode)
      ) {
        return jsonResponse(
          { error: 'Kode tenant harus 2-6 karakter angka atau huruf (contoh: 02).' },
          400
        );
      }

      const plan = String(body.plan || 'pro').trim().slice(0, 40) || 'pro';
      const status: 'active' | 'suspended' = body.status === 'suspended' ? 'suspended' : 'active';
      const ownerEmail = body.ownerEmail
        ? String(body.ownerEmail).trim().toLowerCase().slice(0, 120)
        : undefined;
      const notes = body.notes ? String(body.notes).trim().slice(0, 500) : undefined;

      const ownerUsernameRaw = String(body.ownerUsername || '').trim();
      const ownerPasswordRaw = String(body.ownerPassword || '');
      const ownerNameRaw = String(body.ownerName || '').trim();
      const shouldSeedOwner = Boolean(ownerUsernameRaw || ownerPasswordRaw);

      if (shouldSeedOwner) {
        const normOwnerUser = normalizeUsername(ownerUsernameRaw);
        if (!isValidUsername(normOwnerUser)) {
          return jsonResponse({ error: 'Username akun Owner tidak valid (min 3 karakter).' }, 400);
        }
        if (!ownerEmail || !isValidEmail(ownerEmail)) {
          return jsonResponse({ error: 'Email Owner valid wajib diisi saat membuat akun Owner.' }, 400);
        }
        if (ownerPasswordRaw.length < 6) {
          return jsonResponse({ error: 'Password akun Owner minimal 6 karakter.' }, 400);
        }
      }

      const existing = await listTenantsFromEdgeDb(env);
      if (existing.some((t) => t.id === rawSlug || t.slug === rawSlug)) {
        return jsonResponse({ error: `Slug studio "${rawSlug}" sudah digunakan.` }, 409);
      }
      if (requestedTenantCode) {
        const codeConflict = existing.find(
          (t) => normalizeEdgeTenantCode(t.tenantCode) === requestedTenantCode
        );
        if (codeConflict) {
          return jsonResponse(
            {
              error: `Kode tenant "${requestedTenantCode}" sudah dipakai oleh studio "${codeConflict.name}".`,
            },
            409
          );
        }
      }
      for (const d of domains) {
        const conflictTenant = existing.find((t) => t.domains.includes(d) || t.primaryDomain === d);
        if (conflictTenant) {
          return jsonResponse(
            { error: `Domain "${d}" sudah terhubung ke studio "${conflictTenant.name}".` },
            409
          );
        }
      }

      const resolvedTenantCode =
        requestedTenantCode ||
        getNextAvailableEdgeTenantCode(existing.map((t) => t.tenantCode || ''));

      const nowIso = new Date().toISOString();
      const newTenant: TenantServerRecord = {
        id: rawSlug,
        tenantCode: resolvedTenantCode,
        slug: rawSlug,
        name,
        domains,
        primaryDomain: primaryDomainInput || domains[0] || undefined,
        status,
        plan,
        ownerEmail,
        notes,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await sbUpsert(sb.url, sb.serviceKey, 'mua_tenants', [mapTenantRecordToRow(newTenant)]);
      await writeEdgeTenantCode(env, newTenant.id, resolvedTenantCode);
      await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
        {
          id: newTenant.id,
          tenant_id: newTenant.id,
          profile: {
            atelierName: newTenant.name,
            tagline: 'Studio Rias & Dekorasi',
            email: ownerEmail || '',
          },
          homepage_config: {},
          integration_config: {
            supabaseSyncEnabled: true,
          },
          updated_at: nowIso,
        },
      ]).catch(() => {});

      let createdOwner;
      if (shouldSeedOwner && ownerEmail) {
        const normOwnerUser = normalizeUsername(ownerUsernameRaw);
        const ownerUser: StoredUser = {
          id: `user-${crypto.randomUUID()}`,
          tenant_id: newTenant.id,
          username: normOwnerUser,
          email: ownerEmail,
          name: ownerNameRaw.length >= 2 ? ownerNameRaw : `Owner ${newTenant.name}`,
          role: 'Owner',
          password_hash: await hashPassword(ownerPasswordRaw),
          created_at: nowIso,
        };
        await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [ownerUser]);
        createdOwner = sanitizeUser(ownerUser);
      }

      return jsonResponse({ tenant: newTenant, ownerUser: createdOwner }, 201);
    }

    if (subPath.startsWith('tenants/') && (method === 'PATCH' || method === 'DELETE')) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat mengelola tenant.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database Supabase belum terhubung.' }, 503);

      const targetId = sanitizeTenantId(decodeURIComponent(subPath.slice('tenants/'.length)));
      if (method === 'DELETE') {
        if (targetId === 'default') {
          return jsonResponse({ error: 'Tenant utama (default) tidak dapat dihapus.' }, 400);
        }
        const tenantChildTables = [
          'mua_payment_transactions',
          'mua_bookings',
          'mua_cash_accounts',
          'mua_packages',
          'mua_portfolio',
          'mua_reviews',
          'mua_schedule_blocks',
        ];
        for (const table of tenantChildTables) {
          const delRes = await fetch(
            `${sb.url}/rest/v1/${table}?tenant_id=eq.${encodeURIComponent(targetId)}`,
            { method: 'DELETE', headers: sbHeaders(sb.serviceKey) }
          );
          if (!delRes.ok) {
            const txt = await delRes.text();
            throw new Error(`Supabase delete ${table} HTTP ${delRes.status}: ${txt.slice(0, 160)}`);
          }
        }
        const delUsersRes = await fetch(
          `${sb.url}/rest/v1/mua_users?tenant_id=eq.${encodeURIComponent(targetId)}&role=neq.${encodeURIComponent('Super Admin')}`,
          { method: 'DELETE', headers: sbHeaders(sb.serviceKey) }
        );
        if (!delUsersRes.ok) {
          const txt = await delUsersRes.text();
          throw new Error(`Supabase delete mua_users HTTP ${delUsersRes.status}: ${txt.slice(0, 160)}`);
        }
        await sbDeleteById(sb.url, sb.serviceKey, 'mua_atelier_config', targetId);
        const delCfgTenantRes = await fetch(
          `${sb.url}/rest/v1/mua_atelier_config?tenant_id=eq.${encodeURIComponent(targetId)}`,
          { method: 'DELETE', headers: sbHeaders(sb.serviceKey) }
        );
        if (!delCfgTenantRes.ok) {
          const txt = await delCfgTenantRes.text();
          throw new Error(
            `Supabase delete mua_atelier_config HTTP ${delCfgTenantRes.status}: ${txt.slice(0, 160)}`
          );
        }
        await sbDeleteById(sb.url, sb.serviceKey, 'mua_tenants', targetId);
        return jsonResponse({ ok: true });
      }

      const existing = await listTenantsFromEdgeDb(env);
      const target = existing.find((t) => t.id === targetId);
      if (!target) return jsonResponse({ error: 'Tenant tidak ditemukan.' }, 404);

      const body = await parseJsonBody(request);
      const nextName =
        body.name !== undefined ? String(body.name).trim().slice(0, 120) : target.name;
      if (nextName.length < 2) {
        return jsonResponse({ error: 'Nama studio minimal 2 karakter.' }, 400);
      }

      const nextDomains =
        body.domains !== undefined ? normalizeDomainsList(body.domains) : [...target.domains];
      const nextPrimary =
        body.primaryDomain !== undefined
          ? normalizeDomainHost(String(body.primaryDomain)) || undefined
          : target.primaryDomain;
      if (body.primaryDomain && !nextPrimary) {
        return jsonResponse({ error: 'Format primary domain tidak valid.' }, 400);
      }
      if (nextPrimary && !nextDomains.includes(nextPrimary)) {
        nextDomains.unshift(nextPrimary);
      }

      for (const d of nextDomains) {
        const conflictTenant = existing.find(
          (t) => t.id !== targetId && (t.domains.includes(d) || t.primaryDomain === d)
        );
        if (conflictTenant) {
          return jsonResponse(
            { error: `Domain "${d}" sudah dipakai oleh studio "${conflictTenant.name}".` },
            409
          );
        }
      }

      let nextTenantCode =
        normalizeEdgeTenantCode(target.tenantCode) || (targetId === 'default' ? '01' : '02');
      if (body.tenantCode !== undefined) {
        const requestedCode = normalizeEdgeTenantCode(body.tenantCode);
        if (!requestedCode || !/^[A-Z0-9]{2,6}$/.test(requestedCode)) {
          return jsonResponse(
            { error: 'Kode tenant harus 2-6 karakter angka atau huruf (contoh: 01, 02).' },
            400
          );
        }
        const codeConflict = existing.find(
          (t) => t.id !== targetId && normalizeEdgeTenantCode(t.tenantCode) === requestedCode
        );
        if (codeConflict) {
          return jsonResponse(
            {
              error: `Kode tenant "${requestedCode}" sudah dipakai oleh studio "${codeConflict.name}".`,
            },
            409
          );
        }
        nextTenantCode = requestedCode;
      }

      const nextStatus: 'active' | 'suspended' =
        targetId === 'default'
          ? 'active'
          : body.status === 'suspended'
          ? 'suspended'
          : body.status === 'active'
          ? 'active'
          : target.status;

      const updated: TenantServerRecord = {
        ...target,
        tenantCode: nextTenantCode,
        name: nextName,
        domains: nextDomains,
        primaryDomain: nextPrimary || nextDomains[0] || undefined,
        status: nextStatus,
        plan: body.plan !== undefined ? String(body.plan).trim().slice(0, 40) || 'pro' : target.plan,
        ownerEmail:
          body.ownerEmail !== undefined
            ? String(body.ownerEmail).trim().toLowerCase().slice(0, 120) || undefined
            : target.ownerEmail,
        notes:
          body.notes !== undefined
            ? String(body.notes).trim().slice(0, 500) || undefined
            : target.notes,
        updatedAt: new Date().toISOString(),
      };

      await sbUpsert(sb.url, sb.serviceKey, 'mua_tenants', [mapTenantRecordToRow(updated)]);
      await writeEdgeTenantCode(env, targetId, nextTenantCode);
      return jsonResponse({ tenant: updated });
    }

    // 2C. PLATFORM SUBSCRIPTION SERVICES & TENANT SUBSCRIBE ROUTES
    if (subPath === 'platform/services' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Akses ditolak.' }, 403);
      }
      const { effectiveTenantId } = await resolveEffectiveTenantEdge(request, env, url, auth.user);
      const [services, tenants, subMeta, allOrders, platformBilling] = await Promise.all([
        readEdgePlatformServices(env),
        listTenantsFromEdgeDb(env),
        readAllEdgeTenantSubscriptions(env),
        readEdgeSubscriptionOrders(env),
        readEdgePlatformBillingConfig(env),
      ]);
      const baseTenant =
        tenants.find((t) => t.id === effectiveTenantId) || {
          ...DEFAULT_TENANT_RECORD,
          id: effectiveTenantId,
          slug: effectiveTenantId,
        };
      const m = subMeta[effectiveTenantId];
      return jsonResponse({
        services,
        currentTenant: {
          ...baseTenant,
          plan: m?.plan || baseTenant.plan,
          subscriptionExpiresAt: m?.expiresAt,
        },
        subscriptionMeta: m || null,
        tenantOrders: allOrders.filter((o) => o.tenantId === effectiveTenantId),
        platformBilling,
      });
    }

    if (subPath === 'platform/services' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat mengelola layanan platform.' }, 403);
      }
      const body = await parseJsonBody(request);
      if (!Array.isArray(body.services)) {
        return jsonResponse({ error: 'Format daftar layanan (services) tidak valid.' }, 400);
      }
      try {
        const services = await writeEdgePlatformServices(env, body.services);
        return jsonResponse({ services });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal menyimpan layanan platform.' },
          502
        );
      }
    }

    if (subPath === 'tenant/subscribe' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse(
          { error: 'Hanya Super Admin yang dapat mengaktifkan layanan langsung tanpa checkout.' },
          403
        );
      }

      const body = await parseJsonBody(request);
      const serviceId = String(body.serviceId || '').trim();
      if (!serviceId) return jsonResponse({ error: 'ID layanan langganan wajib dipilih.' }, 400);

      const { effectiveTenantId } = await resolveEffectiveTenantEdge(request, env, url, auth.user);
      const targetTenantId =
        typeof body.tenantId === 'string' && body.tenantId.trim()
          ? sanitizeTenantId(body.tenantId)
          : effectiveTenantId;

      try {
        const result = await subscribeEdgeTenantToService(env, targetTenantId, serviceId);
        return jsonResponse({
          ok: true,
          tenant: { ...result.tenant, subscriptionExpiresAt: result.subscription.expiresAt },
          subscriptionMeta: result.subscription,
        });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal mengaktifkan langganan tenant.' },
          400
        );
      }
    }

    if (subPath === 'tenant/subscription-checkout' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Hanya Owner atau Super Admin yang dapat melakukan checkout.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database Supabase belum terhubung di server.' }, 503);

      const body = await parseJsonBody(request);
      const serviceId = String(body.serviceId || '').trim();
      if (!serviceId) return jsonResponse({ error: 'Pilih paket layanan yang ingin dibeli.' }, 400);

      const { effectiveTenantId } = await resolveEffectiveTenantEdge(request, env, url, auth.user);
      const targetTenantId =
        auth.user.role === 'Super Admin' && typeof body.tenantId === 'string' && body.tenantId.trim()
          ? sanitizeTenantId(body.tenantId)
          : effectiveTenantId;

      const rawMethod = String(body.paymentMethod || 'transfer_bank');
      const paymentMethod: EdgeTenantSubscriptionOrder['paymentMethod'] =
        rawMethod === 'qris'
          ? 'qris'
          : rawMethod === 'virtual_account'
          ? 'virtual_account'
          : 'transfer_bank';

      const [services, tenants, existingOrders] = await Promise.all([
        readEdgePlatformServices(env),
        listTenantsFromEdgeDb(env),
        readEdgeSubscriptionOrders(env),
      ]);
      const chosen = services.find((s) => s.id === serviceId && s.isActive);
      if (!chosen) {
        return jsonResponse({ error: 'Layanan langganan tidak ditemukan atau sedang nonaktif.' }, 404);
      }
      const tenant = tenants.find((t) => t.id === targetTenantId) || {
        ...DEFAULT_TENANT_RECORD,
        id: targetTenantId,
        slug: targetTenantId,
      };

      const senderName = typeof body.paymentSenderName === 'string' ? body.paymentSenderName.trim().slice(0, 120) : '';
      const receiptUrl =
        typeof body.paymentReceiptUrl === 'string'
          ? sanitizeEdgeDisplayUrl(body.paymentReceiptUrl) || ''
          : '';
      const hasPaymentProof = Boolean(senderName || receiptUrl);
      const nowIso = new Date().toISOString();

      const newOrder: EdgeTenantSubscriptionOrder = {
        id: `subord-${crypto.randomUUID()}`,
        invoiceCode: generateEdgeSubInvoiceCode(existingOrders),
        tenantId: targetTenantId,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
        serviceId: chosen.id,
        serviceCode: chosen.code || chosen.id,
        serviceName: chosen.name,
        billingCycle: chosen.billingCycle,
        amount: chosen.defaultPrice,
        paymentMethod,
        paymentBankName:
          typeof body.paymentBankName === 'string' && body.paymentBankName.trim()
            ? body.paymentBankName.trim().slice(0, 80)
            : undefined,
        paymentSenderName: senderName || undefined,
        paymentReceiptUrl: receiptUrl || undefined,
        paymentNotes:
          typeof body.paymentNotes === 'string' && body.paymentNotes.trim()
            ? body.paymentNotes.trim().slice(0, 500)
            : undefined,
        submittedByEmail: auth.user.email,
        submittedByName: auth.user.name,
        status: hasPaymentProof ? 'waiting_confirmation' : 'pending_payment',
        createdAt: nowIso,
        paidSubmittedAt: hasPaymentProof ? nowIso : undefined,
      };

      await persistEdgeSubscriptionOrders(env, [newOrder, ...existingOrders]);
      return jsonResponse({ ok: true, order: newOrder }, 201);
    }

    if (
      subPath.startsWith('tenant/subscription-orders/') &&
      subPath.endsWith('/confirm-payment') &&
      method === 'POST'
    ) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Akses ditolak.' }, 403);
      }
      const orderId = decodeURIComponent(
        subPath.slice('tenant/subscription-orders/'.length, -'/confirm-payment'.length)
      ).trim();
      const { effectiveTenantId } = await resolveEffectiveTenantEdge(request, env, url, auth.user);
      const orders = await readEdgeSubscriptionOrders(env);
      const target = orders.find((o) => o.id === orderId);
      if (!target) {
        return jsonResponse({ error: 'Order checkout langganan tidak ditemukan.' }, 404);
      }
      if (auth.user.role !== 'Super Admin' && target.tenantId !== effectiveTenantId) {
        return jsonResponse(
          { error: 'Anda tidak memiliki akses ke tagihan langganan tenant lain.' },
          403
        );
      }
      if (target.status === 'confirmed') {
        return jsonResponse({ error: 'Tagihan langganan ini sudah terkonfirmasi dan aktif.' }, 400);
      }

      const body = await parseJsonBody(request);
      const rawMethod = String(body.paymentMethod || '');
      const paymentMethod =
        rawMethod === 'qris'
          ? 'qris'
          : rawMethod === 'virtual_account'
          ? 'virtual_account'
          : rawMethod === 'transfer_bank'
          ? 'transfer_bank'
          : target.paymentMethod;
      const nowIso = new Date().toISOString();
      const updated: EdgeTenantSubscriptionOrder = {
        ...target,
        paymentMethod,
        paymentBankName:
          typeof body.paymentBankName === 'string'
            ? body.paymentBankName.trim().slice(0, 80) || undefined
            : target.paymentBankName,
        paymentSenderName:
          typeof body.paymentSenderName === 'string'
            ? body.paymentSenderName.trim().slice(0, 120) || undefined
            : target.paymentSenderName,
        paymentReceiptUrl:
          typeof body.paymentReceiptUrl === 'string'
            ? sanitizeEdgeDisplayUrl(body.paymentReceiptUrl) || undefined
            : target.paymentReceiptUrl,
        paymentNotes:
          typeof body.paymentNotes === 'string'
            ? body.paymentNotes.trim().slice(0, 500) || undefined
            : target.paymentNotes,
        status: 'waiting_confirmation',
        paidSubmittedAt: nowIso,
        rejectionReason: undefined,
      };
      await persistEdgeSubscriptionOrders(
        env,
        orders.map((o) => (o.id === target.id ? updated : o))
      );
      return jsonResponse({ ok: true, order: updated });
    }

    if (subPath === 'super-admin/subscription-orders' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat melihat semua tagihan tenant.' }, 403);
      }
      const [orders, platformBilling] = await Promise.all([
        readEdgeSubscriptionOrders(env),
        readEdgePlatformBillingConfig(env),
      ]);
      return jsonResponse({ orders, platformBilling });
    }

    if (subPath === 'super-admin/platform-billing' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat mengubah rekening platform.' }, 403);
      }
      const body = await parseJsonBody(request);
      try {
        const platformBilling = await writeEdgePlatformBillingConfig(env, {
          bankName: typeof body.bankName === 'string' ? body.bankName : undefined,
          accountNumber: typeof body.accountNumber === 'string' ? body.accountNumber : undefined,
          accountHolder: typeof body.accountHolder === 'string' ? body.accountHolder : undefined,
          qrisImageUrl: typeof body.qrisImageUrl === 'string' ? body.qrisImageUrl : undefined,
          qrisNote: typeof body.qrisNote === 'string' ? body.qrisNote : undefined,
          whatsappContact: typeof body.whatsappContact === 'string' ? body.whatsappContact : undefined,
        });
        return jsonResponse({ ok: true, platformBilling });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan rekening platform.' },
          502
        );
      }
    }

    if (
      subPath.startsWith('super-admin/subscription-orders/') &&
      subPath.endsWith('/approve') &&
      method === 'POST'
    ) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat mengonfirmasi pembayaran tenant.' }, 403);
      }
      const orderId = decodeURIComponent(
        subPath.slice('super-admin/subscription-orders/'.length, -'/approve'.length)
      ).trim();
      const orders = await readEdgeSubscriptionOrders(env);
      const target = orders.find((o) => o.id === orderId);
      if (!target) {
        return jsonResponse({ error: 'Order langganan tidak ditemukan.' }, 404);
      }
      try {
        const result = await subscribeEdgeTenantToService(env, target.tenantId, target.serviceId);
        const nowIso = new Date().toISOString();
        const updatedOrder: EdgeTenantSubscriptionOrder = {
          ...target,
          status: 'confirmed',
          confirmedAt: nowIso,
          confirmedBy: auth.user.name || 'Super Admin',
          rejectionReason: undefined,
          activatedExpiresAt: result.subscription.expiresAt,
        };
        await persistEdgeSubscriptionOrders(
          env,
          orders.map((o) => (o.id === target.id ? updatedOrder : o))
        );
        return jsonResponse({
          ok: true,
          order: updatedOrder,
          tenant: {
            ...result.tenant,
            subscriptionExpiresAt: result.subscription.expiresAt,
          },
          subscriptionMeta: result.subscription,
        });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal mengonfirmasi pembayaran langganan.' },
          400
        );
      }
    }

    if (
      subPath.startsWith('super-admin/subscription-orders/') &&
      subPath.endsWith('/reject') &&
      method === 'POST'
    ) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat menolak pembayaran tenant.' }, 403);
      }
      const orderId = decodeURIComponent(
        subPath.slice('super-admin/subscription-orders/'.length, -'/reject'.length)
      ).trim();
      const orders = await readEdgeSubscriptionOrders(env);
      const target = orders.find((o) => o.id === orderId);
      if (!target) {
        return jsonResponse({ error: 'Order langganan tidak ditemukan.' }, 404);
      }
      if (target.status === 'confirmed') {
        return jsonResponse(
          { error: 'Order yang sudah terkonfirmasi aktif tidak dapat ditolak.' },
          400
        );
      }
      const body = await parseJsonBody(request);
      const updatedOrder: EdgeTenantSubscriptionOrder = {
        ...target,
        status: 'rejected',
        rejectionReason:
          typeof body.reason === 'string' && body.reason.trim()
            ? body.reason.trim().slice(0, 300)
            : 'Bukti pembayaran belum sesuai. Silakan periksa dan kirim ulang bukti transfer.',
      };
      await persistEdgeSubscriptionOrders(
        env,
        orders.map((o) => (o.id === target.id ? updatedOrder : o))
      );
      return jsonResponse({ ok: true, order: updatedOrder });
    }

    // 3. PERSISTENT STORE ROUTES (DIRECT SUPABASE ONLY)
    if (subPath === 'store/bootstrap' && method === 'GET') {
      const sb = getSupabaseServerCreds(env);
      const { token } = extractTokenFromEdgeRequest(request);
      const secret = getAuthSecret(env);
      let authUser: StoredUser | null = null;
      if (sb && secret && token) {
        const authRes = await resolveAuthUser(request, env, url);
        authUser = authRes.user;
      }

      const { effectiveTenant, effectiveTenantId, userMatchesDomain } =
        await resolveEffectiveTenantEdge(request, env, url, authUser);
      const tenantSummary = toPublicTenantSummary(effectiveTenant);

      const isStaff = Boolean(
        authUser &&
          ['Super Admin', 'Owner', 'Admin'].includes(authUser.role) &&
          userMatchesDomain
      );
      const isClient = Boolean(authUser && authUser.role === 'Client' && userMatchesDomain);

      if (effectiveTenant.status === 'suspended' && authUser?.role !== 'Super Admin') {
        return jsonResponse({
          roleScope: 'public',
          databaseConnected: false,
          tenantSuspended: true,
          tenant: tenantSummary,
          databaseError: 'Studio ini sedang dinonaktifkan sementara oleh pengelola platform.',
          appVersion: 'V1.0.9',
          data: {},
        });
      }

      if (!sb) {
        return jsonResponse({
          roleScope: isStaff ? 'staff' : isClient ? 'client' : 'public',
          databaseConnected: false,
          tenant: tenantSummary,
          databaseError: 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diatur di Secrets Cloudflare Pages.',
          appVersion: 'V1.0.9',
          data: {},
        });
      }

      const [db, integrations] = await Promise.all([
        pullAllFromSupabase(sb.url, sb.serviceKey, effectiveTenantId),
        readIntegrationConfig(env, effectiveTenantId),
      ]);
      const appVersion =
        Array.isArray(integrations.changelogs) && integrations.changelogs[0]?.version
          ? String(integrations.changelogs[0].version).trim()
          : 'V1.0.9';
      const allBookings = Array.isArray(db.bookings)
        ? (db.bookings as Array<Record<string, unknown>>)
        : [];
      const publicReviews = Array.isArray(db.reviews)
        ? (db.reviews as Array<Record<string, unknown>>).filter(
            (r) => isStaff || r.isPublished !== false
          )
        : [];
      const activePublicPromotions = Array.isArray(db.promotions)
        ? (db.promotions as Array<Record<string, unknown>>).filter((p) => p.isActive !== false)
        : [];

      if (isStaff) {
        const isSuperAdminCaller = authUser?.role === 'Super Admin';
        return jsonResponse({
          roleScope: 'staff',
          databaseConnected: true,
          tenant: tenantSummary,
          appVersion,
          data: db,
          integrations: isSuperAdminCaller
            ? integrations
            : {
                ...integrations,
                supabaseUrl: '',
                supabaseAnonKey: '',
                r2AccountId: '',
                r2BucketName: '',
                r2PublicDomain: '',
              },
        });
      }

      const clientBookings = isClient
        ? allBookings.filter(
            (b) =>
              String(b.clientEmail || '')
                .trim()
                .toLowerCase() === authUser!.email.toLowerCase()
          )
        : undefined;

      const bookedSlots = allBookings
        .filter((b) => b.status !== 'cancelled')
        .map((b) => ({
          eventDate: b.eventDate,
          eventTime: b.eventTime,
          status: b.status,
          hasBlCode: Boolean(b.blCode),
        }));

      const publicBankAccounts = Array.isArray(db.cashAccounts)
        ? (db.cashAccounts as Array<Record<string, unknown>>)
            .filter((a) => a.type === 'bank' && a.isActive !== false)
            .map((a) => ({
              id: a.id,
              name: a.name,
              type: 'bank',
              accountNumber: a.accountNumber,
              accountHolder: a.accountHolder,
              openingBalance: 0,
              isActive: true,
            }))
        : [];

      return jsonResponse({
        roleScope: isClient ? 'client' : 'public',
        databaseConnected: true,
        tenant: tenantSummary,
        appVersion,
        data: {
          packages: db.packages,
          portfolio: db.portfolio,
          reviews: publicReviews,
          schedule: db.schedule,
          profile: db.profile,
          homepageConfig: db.homepageConfig,
          serviceCategories: db.serviceCategories,
          eventTypes: db.eventTypes,
          promotions: activePublicPromotions,
          cashAccounts: publicBankAccounts,
          bookings: clientBookings,
          bookedSlots,
          updatedAt: db.updatedAt,
        },
      });
    }

    if (subPath === 'store/sync' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) {
        return jsonResponse(
          { error: 'Database Supabase belum terhubung di Cloudflare Pages Secrets.' },
          503
        );
      }
      const tid = auth.effectiveTenantId || 'default';
      const body = await parseJsonBody(request);
      if (Array.isArray(body.expenses)) {
        const isApprover = auth.user.role === 'Owner' || auth.user.role === 'Super Admin';
        const existingRows = await sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(tid)}&select=integration_config`
        ).catch(() => []);
        const existingCfg =
          existingRows[0]?.integration_config &&
          typeof existingRows[0].integration_config === 'object'
            ? (existingRows[0].integration_config as Record<string, unknown>)
            : {};
        const existingMeta =
          existingCfg.catalogMeta && typeof existingCfg.catalogMeta === 'object'
            ? (existingCfg.catalogMeta as Record<string, unknown>)
            : {};
        const existingExpenses = Array.isArray(existingMeta.expenses)
          ? (existingMeta.expenses as Array<Record<string, unknown>>)
          : [];
        const existingById = new Map<string, Record<string, unknown>>();
        for (const item of existingExpenses) {
          if (item && typeof item === 'object' && item.id) {
            existingById.set(String(item.id), item);
          }
        }

        const nextExpenses: Array<Record<string, unknown>> = [];
        const seenIds = new Set<string>();
        if (!isApprover) {
          for (const prev of existingExpenses) {
            if (prev && (prev.status === 'approved' || prev.status === 'paid') && prev.id) {
              const pid = String(prev.id);
              nextExpenses.push(prev);
              seenIds.add(pid);
            }
          }
        }

        for (const rawItem of body.expenses.slice(0, 1000)) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const e = rawItem as Record<string, unknown>;
          const id = String(e.id || '').trim().slice(0, 80);
          if (!id || seenIds.has(id)) continue;
          const prev = existingById.get(id);
          const rawStatus = String(e.status || 'pending');
          const validStatus =
            rawStatus === 'pending' ||
            rawStatus === 'approved' ||
            rawStatus === 'rejected' ||
            rawStatus === 'paid'
              ? rawStatus
              : 'pending';
          const amountNum = Number(e.amount);
          const safeAmount =
            Number.isFinite(amountNum) && amountNum >= 0 ? Math.min(amountNum, 1e12) : 0;
          const receiptUrl = sanitizeEdgeDisplayUrl(e.receiptUrl, { allowPdfDataUrl: true });
          const createdAt =
            typeof prev?.createdAt === 'string' && prev.createdAt
              ? prev.createdAt
              : typeof e.createdAt === 'string' && e.createdAt
                ? e.createdAt.slice(0, 40)
                : new Date().toISOString();

          if (!isApprover) {
            const prevStatus =
              prev?.status === 'pending' ||
              prev?.status === 'rejected' ||
              prev?.status === 'approved' ||
              prev?.status === 'paid'
                ? prev.status
                : 'pending';
            nextExpenses.push({
              id,
              expenseCode: String(prev?.expenseCode || e.expenseCode || '').trim().slice(0, 40),
              date: String(e.date || '').trim().slice(0, 20),
              expenseType: String(e.expenseType || 'Lainnya').trim().slice(0, 100),
              title: String(e.title || '').trim().slice(0, 200),
              description: e.description ? String(e.description).trim().slice(0, 1000) : undefined,
              amount: safeAmount,
              cashAccountId: e.cashAccountId
                ? String(e.cashAccountId).trim().slice(0, 80)
                : undefined,
              accountName: e.accountName ? String(e.accountName).trim().slice(0, 120) : undefined,
              status: prev ? prevStatus : 'pending',
              receiptUrl,
              submittedBy: String(prev?.submittedBy || auth.user.name || 'Admin').slice(0, 120),
              submittedByRole: String(prev?.submittedByRole || auth.user.role || 'Admin').slice(0, 40),
              approvedBy: undefined,
              approvedAt: undefined,
              createdAt,
            });
          } else {
            const wasApproved = prev?.status === 'approved' || prev?.status === 'paid';
            const isNowApproved = validStatus === 'approved' || validStatus === 'paid';
            nextExpenses.push({
              id,
              expenseCode: String(e.expenseCode || prev?.expenseCode || '').trim().slice(0, 40),
              date: String(e.date || '').trim().slice(0, 20),
              expenseType: String(e.expenseType || 'Lainnya').trim().slice(0, 100),
              title: String(e.title || '').trim().slice(0, 200),
              description: e.description ? String(e.description).trim().slice(0, 1000) : undefined,
              amount: safeAmount,
              cashAccountId: e.cashAccountId
                ? String(e.cashAccountId).trim().slice(0, 80)
                : undefined,
              accountName: e.accountName ? String(e.accountName).trim().slice(0, 120) : undefined,
              status: validStatus,
              receiptUrl,
              submittedBy: String(
                prev?.submittedBy || e.submittedBy || auth.user.name || 'Owner'
              ).slice(0, 120),
              submittedByRole: String(
                prev?.submittedByRole || e.submittedByRole || auth.user.role || 'Owner'
              ).slice(0, 40),
              approvedBy: isNowApproved
                ? String((wasApproved ? prev?.approvedBy : undefined) || auth.user.name || 'Owner').slice(0, 120)
                : validStatus === 'rejected'
                  ? String(auth.user.name || 'Owner').slice(0, 120)
                  : undefined,
              approvedAt: isNowApproved
                ? String((wasApproved ? prev?.approvedAt : undefined) || new Date().toISOString()).slice(0, 40)
                : validStatus === 'rejected'
                  ? new Date().toISOString()
                  : undefined,
              createdAt,
            });
          }
          seenIds.add(id);
        }
        body.expenses = nextExpenses;
      }

      const counts = await pushPayloadToSupabase(sb.url, sb.serviceKey, body, tid);
      return jsonResponse({ ok: true, updatedAt: new Date().toISOString(), counts });
    }

    if (subPath === 'store/reset-db' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) {
        return jsonResponse({ error: 'Database Supabase belum terhubung.' }, 503);
      }
      const tid = auth.effectiveTenantId || 'default';
      await pushPayloadToSupabase(
        sb.url,
        sb.serviceKey,
        {
          packages: [],
          portfolio: [],
          reviews: [],
          bookings: [],
          schedule: [],
          cashAccounts: [],
          paymentTransactions: [],
          promotions: [],
          serviceCategories: [],
          eventTypes: [],
          expenses: [],
        },
        tid
      );
      return jsonResponse({ ok: true, message: 'Seluruh data tabel Supabase berhasil dikosongkan.' });
    }

    if (subPath === 'public/bookings' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database server belum dikonfigurasi.' }, 503);
      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse(
          { error: 'Layanan pemesanan untuk studio ini sedang dinonaktifkan sementara.' },
          403
        );
      }
      const tid = domainTenant.id;
      const body = await parseJsonBody(request);
      const booking = body.booking as Record<string, unknown> | undefined;
      if (
        !booking ||
        typeof booking !== 'object' ||
        !String(booking.clientName || '').trim() ||
        !String(booking.clientPhone || '').trim() ||
        !String(booking.eventDate || '').trim() ||
        !String(booking.serviceName || '').trim()
      ) {
        return jsonResponse({ error: 'Data pemesanan tidak lengkap.' }, 400);
      }

      const validCat =
        booking.bookingCategory === 'decor' ||
        booking.bookingCategory === 'makeup' ||
        booking.bookingCategory === 'both'
          ? booking.bookingCategory
          : 'makeup';

      const rawCartItems = Array.isArray(booking.cartItems)
        ? (booking.cartItems as Array<Record<string, unknown>>)
            .slice(0, 30)
            .map((item) => ({
              packageId: String(item.packageId || '').slice(0, 80),
              name: String(item.name || '').trim().slice(0, 160),
              division: String(item.division || 'general').trim().slice(0, 60),
              unitPrice: Math.max(0, Number(item.unitPrice) || 0),
              quantity: Math.max(1, Math.min(99, Number(item.quantity) || 1)),
              subtotal: Math.max(0, Number(item.subtotal) || 0),
            }))
        : undefined;

      const validPaymentPlan =
        booking.paymentPlan === 'full' || booking.paymentPlan === 'dp'
          ? booking.paymentPlan
          : 'dp';

      const validPaymentMethod =
        booking.paymentMethod === 'transfer' ||
        booking.paymentMethod === 'cash' ||
        booking.paymentMethod === 'qris'
          ? booking.paymentMethod
          : undefined;

      const bookingRandHex = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
      const sanitizedBooking: Record<string, unknown> = {
        id: `booking-${Date.now()}-${bookingRandHex}`,
        bookingCode: String(booking.bookingCode || booking.soCode || `BK-${Date.now()}`)
          .trim()
          .slice(0, 60),
        clientCode: booking.clientCode
          ? String(booking.clientCode).trim().toUpperCase().slice(0, 40)
          : undefined,
        soCode: booking.soCode ? String(booking.soCode).trim().slice(0, 60) : undefined,
        bookingCategory: validCat,
        decorEventType: booking.decorEventType
          ? String(booking.decorEventType).trim().slice(0, 80)
          : undefined,
        decorWidthMeters:
          booking.decorWidthMeters !== undefined && booking.decorWidthMeters !== null
            ? Number(booking.decorWidthMeters)
            : undefined,
        partnerName: booking.partnerName
          ? String(booking.partnerName).trim().slice(0, 120)
          : undefined,
        parentsName: booking.parentsName
          ? String(booking.parentsName).trim().slice(0, 160)
          : undefined,
        akadTime: booking.akadTime ? String(booking.akadTime).trim().slice(0, 20) : undefined,
        additionalMakeupCount:
          booking.additionalMakeupCount !== undefined && booking.additionalMakeupCount !== null
            ? Math.max(0, Number(booking.additionalMakeupCount) || 0)
            : 0,
        socialMediaHandle: booking.socialMediaHandle
          ? String(booking.socialMediaHandle).trim().slice(0, 100)
          : undefined,
        decorPackageId: booking.decorPackageId
          ? String(booking.decorPackageId).trim().slice(0, 80)
          : undefined,
        decorPackageName: booking.decorPackageName
          ? String(booking.decorPackageName).trim().slice(0, 160)
          : undefined,
        decorPrice:
          booking.decorPrice !== undefined && booking.decorPrice !== null
            ? Math.max(0, Number(booking.decorPrice) || 0)
            : undefined,
        makeupPrice:
          booking.makeupPrice !== undefined && booking.makeupPrice !== null
            ? Math.max(0, Number(booking.makeupPrice) || 0)
            : undefined,
        serviceId: booking.serviceId ? String(booking.serviceId).trim().slice(0, 80) : undefined,
        serviceName: String(booking.serviceName).trim().slice(0, 160),
        eventDate: String(booking.eventDate).trim().slice(0, 20),
        eventTime: String(booking.eventTime || '').trim().slice(0, 20),
        guestCount: Math.max(1, Math.min(500, Number(booking.guestCount) || 1)),
        estimatedGuests:
          booking.estimatedGuests !== undefined &&
          booking.estimatedGuests !== null &&
          String(booking.estimatedGuests).trim() !== '' &&
          Number.isFinite(Number(booking.estimatedGuests)) &&
          Number(booking.estimatedGuests) > 0
            ? Math.max(1, Math.min(50000, Math.round(Number(booking.estimatedGuests))))
            : undefined,
        cartItems: rawCartItems,
        paymentPlan: validPaymentPlan,
        paymentMethod: validPaymentMethod,
        selectedBankAccountId: booking.selectedBankAccountId
          ? String(booking.selectedBankAccountId).trim().slice(0, 80)
          : undefined,
        selectedBankName: booking.selectedBankName
          ? String(booking.selectedBankName).trim().slice(0, 120)
          : undefined,
        paymentSenderName: booking.paymentSenderName
          ? String(booking.paymentSenderName).trim().slice(0, 120)
          : undefined,
        eventLocationMapsUrl: sanitizeEdgeDisplayUrl(booking.eventLocationMapsUrl),
        eventLocationLatitude: booking.eventLocationLatitude
          ? String(booking.eventLocationLatitude).trim().slice(0, 32)
          : undefined,
        eventLocationLongitude: booking.eventLocationLongitude
          ? String(booking.eventLocationLongitude).trim().slice(0, 32)
          : undefined,
        estimatedDistanceKm:
          booking.estimatedDistanceKm !== undefined &&
          booking.estimatedDistanceKm !== null &&
          String(booking.estimatedDistanceKm).trim() !== '' &&
          Number.isFinite(Number(booking.estimatedDistanceKm)) &&
          Number(booking.estimatedDistanceKm) >= 0
            ? Math.round(Math.min(20000, Number(booking.estimatedDistanceKm)) * 10) / 10
            : undefined,
        decorColorTheme: booking.decorColorTheme
          ? String(booking.decorColorTheme).trim().slice(0, 160)
          : undefined,
        decorLoadingTime: booking.decorLoadingTime
          ? String(booking.decorLoadingTime).trim().slice(0, 40)
          : undefined,
        decorMoodboardUrl: sanitizeEdgeDisplayUrl(booking.decorMoodboardUrl),
        readyTime: booking.readyTime ? String(booking.readyTime).trim().slice(0, 40) : undefined,
        hairOrHijabStyle: booking.hairOrHijabStyle
          ? String(booking.hairOrHijabStyle).trim().slice(0, 160)
          : undefined,
        lookReferenceUrl: sanitizeEdgeDisplayUrl(booking.lookReferenceUrl),
        paymentReceiptUrl: sanitizeEdgeDisplayUrl(booking.paymentReceiptUrl, {
          allowPdfDataUrl: false,
        }),
        subtotalPrice:
          booking.subtotalPrice !== undefined && booking.subtotalPrice !== null
            ? Math.max(0, Number(booking.subtotalPrice) || 0)
            : undefined,
        discount:
          booking.discount !== undefined && booking.discount !== null
            ? Math.max(0, Number(booking.discount) || 0)
            : 0,
        promoCode: booking.promoCode
          ? String(booking.promoCode).trim().toUpperCase().slice(0, 40)
          : undefined,
        promoId: booking.promoId ? String(booking.promoId).trim().slice(0, 80) : undefined,
        totalPrice: Math.max(0, Number(booking.totalPrice) || 0),
        clientName: String(booking.clientName).trim().slice(0, 120),
        clientPhone: normalizeServerPhone(String(booking.clientPhone)),
        clientEmail: booking.clientEmail ? String(booking.clientEmail).trim().slice(0, 120) : undefined,
        eventLocation: String(booking.eventLocation || '').trim().slice(0, 400),
        notes: booking.notes ? String(booking.notes).trim().slice(0, 500) : undefined,
        dpPaid: 0,
        paymentStatus: 'unpaid',
        status: 'pending',
        rundown: [],
        reminderStatus: {},
        reminderLogs: [],
        createdAt: new Date().toISOString(),
      };

      await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(sanitizedBooking, tid)]);

      const [integrations, configRows, fonnteResolved] = await Promise.all([
        readIntegrationConfig(env, tid),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(tid)}&select=*`
        ).catch(() => []),
        resolveEffectiveFonnteToken(env, tid),
      ]);
      const configRow = configRows[0] || {};
      const integrationCfg =
        configRow.integration_config && typeof configRow.integration_config === 'object'
          ? (configRow.integration_config as Record<string, unknown>)
          : {};
      const catalogMeta =
        integrationCfg.catalogMeta && typeof integrationCfg.catalogMeta === 'object'
          ? (integrationCfg.catalogMeta as Record<string, unknown>)
          : {};

      if (sanitizedBooking.promoId && Array.isArray(catalogMeta.promotions)) {
        const nextPromotions = (catalogMeta.promotions as Array<Record<string, unknown>>).map(
          (p) =>
            p.id === sanitizedBooking.promoId
              ? { ...p, usageCount: (Number(p.usageCount) || 0) + 1 }
              : p
        );
        await pushPayloadToSupabase(
          sb.url,
          sb.serviceKey,
          { promotions: nextPromotions },
          tid
        ).catch(() => {});
      }

      const hasFonnte = Boolean(fonnteResolved.token);
      const orderCreatedTpl =
        integrations.messageTemplates?.order_created || DEFAULT_EDGE_MESSAGE_TEMPLATES.order_created;
      const shouldSendOrderCreated =
        Boolean(integrations.autoSendConfirmation) && Boolean(orderCreatedTpl.enabled);

      if (shouldSendOrderCreated && hasFonnte) {
        const profile =
          configRow.profile && typeof configRow.profile === 'object'
            ? (configRow.profile as Record<string, unknown>)
            : {};
        const originUrl = String(env.APP_URL || url.origin || '').trim();
        const waMsg = renderOrderCreatedEdgeMessage(
          orderCreatedTpl.content,
          sanitizedBooking,
          profile,
          originUrl
        );

        context.waitUntil(
          sendFonnteEdgeMessage(env, String(sanitizedBooking.clientPhone), waMsg, tid)
            .then(async (res) => {
              if (!res.status) return;
              const prevStatus =
                (sanitizedBooking.reminderStatus as Record<string, unknown>) || {};
              const prevLogs = Array.isArray(sanitizedBooking.reminderLogs)
                ? sanitizedBooking.reminderLogs
                : [];
              const updatedBooking = {
                ...sanitizedBooking,
                reminderStatus: {
                  ...prevStatus,
                  confirmationSent: true,
                  lastSentAt: new Date().toISOString(),
                },
                reminderLogs: [
                  {
                    id: `log-${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    type: 'order_created',
                    channel: 'fonnte_api',
                    recipientPhone: sanitizedBooking.clientPhone,
                    recipientName: sanitizedBooking.clientName,
                    status: 'delivered',
                    snippet: `Notifikasi pesanan dibuat terkirim otomatis via server (${String(
                      sanitizedBooking.soCode || sanitizedBooking.bookingCode || ''
                    )})`,
                  },
                  ...prevLogs,
                ],
              };
              await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [
                mapBookingToRow(updatedBooking, tid),
              ]).catch(() => {});
            })
            .catch(() => {})
        );
      }

      return jsonResponse(
        {
          ok: true,
          autoConfirmationEnabled: Boolean(shouldSendOrderCreated && hasFonnte),
        },
        201
      );
    }

    if (subPath === 'public/orders/lookup' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database pesanan belum terhubung.' }, 503);
      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse({ error: 'Layanan studio ini sedang dinonaktifkan sementara.' }, 403);
      }
      const tid = domainTenant.id;
      const body = await parseJsonBody(request);
      const orderCode = String(body.orderCode || '').trim().toUpperCase();
      const normPhone = normalizeServerPhone(String(body.phone || ''));
      if (!orderCode || !normPhone) {
        return jsonResponse({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' }, 400);
      }

      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [bookingRows, cashRows, txRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
      ]);
      const bookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const matched = bookings.find((b) => {
        const candidates = [b.soCode, b.bookingCode, b.inCode, b.blCode]
          .filter(Boolean)
          .map((c) => String(c).trim().toUpperCase());
        const codeMatch = candidates.includes(orderCode);
        const bPhone = normalizeServerPhone(String(b.clientPhone || ''));
        return codeMatch && bPhone === normPhone;
      });

      if (!matched) {
        return jsonResponse(
          { error: 'Pesanan tidak ditemukan. Pastikan kode order dan nomor WhatsApp sesuai.' },
          404
        );
      }

      const bankAccounts = cashRows
        .map(mapRowToCashAccount)
        .filter((a) => a.type === 'bank' && a.isActive !== false)
        .map((a) => ({
          id: a.id,
          name: a.name,
          type: 'bank',
          accountNumber: a.accountNumber,
          accountHolder: a.accountHolder,
          openingBalance: 0,
          isActive: true,
        }));

      const paymentHistory = txRows
        .map(mapRowToTx)
        .filter((tx) => tx.direction === 'in' && tx.bookingId === matched.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .map((tx) => ({
          id: tx.id,
          receiptCode: tx.receiptCode,
          date: tx.date,
          amount: tx.amount,
          method: tx.method,
          category: tx.category,
          accountName: tx.accountName,
          verificationStatus: tx.verificationStatus || 'verified',
          receiptUrl: tx.receiptUrl,
          senderName: tx.senderName,
          rejectionReason: tx.rejectionReason,
          verifiedAt: tx.verifiedAt,
          createdAt: tx.createdAt,
        }));

      return jsonResponse({ ok: true, booking: matched, bankAccounts, paymentHistory });
    }

    if (subPath === 'public/orders/upload-receipt' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database pesanan belum terhubung.' }, 503);
      const body = await parseJsonBody(request);
      const orderCode = String(body.orderCode || '').trim().toUpperCase();
      const normPhone = normalizeServerPhone(String(body.phone || ''));
      if (!orderCode || !normPhone) {
        return jsonResponse({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' }, 400);
      }

      const contentType = String(body.contentType || '').trim().toLowerCase();
      const ext = getAllowedPublicMimeExtension(contentType);
      if (!ext || contentType !== 'image/webp') {
        return jsonResponse(
          { error: 'Setiap gambar yang diunggah wajib dikonversi ke format WebP terlebih dahulu sebelum disimpan ke R2.' },
          400
        );
      }

      const rawBase64 = String(body.base64Data || '');
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!cleanBase64) return jsonResponse({ error: 'File gambar bukti transfer kosong.' }, 400);

      const bytes = base64ToUint8Array(cleanBase64);
      if (bytes.length === 0 || bytes.length > 8 * 1024 * 1024) {
        return jsonResponse(
          { error: 'Ukuran file bukti transfer melebihi batas maksimum 8 MB.' },
          400
        );
      }
      if (!isValidWebpBinary(bytes)) {
        return jsonResponse(
          { error: 'File yang dikirim bukan binary WebP yang valid. Pastikan gambar dikonversi ke WebP sebelum diunggah ke R2.' },
          400
        );
      }

      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse({ error: 'Layanan studio ini sedang dinonaktifkan sementara.' }, 403);
      }
      const tid = domainTenant.id;
      const bookingRows = await sbSelect(
        sb.url,
        sb.serviceKey,
        'mua_bookings',
        `tenant_id=eq.${encodeURIComponent(tid)}&select=*`
      );
      const bookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const matched = bookings.find((b) => {
        const candidates = [b.soCode, b.bookingCode, b.inCode, b.blCode]
          .filter(Boolean)
          .map((c) => String(c).trim().toUpperCase());
        const codeMatch = candidates.includes(orderCode);
        const bPhone = normalizeServerPhone(String(b.clientPhone || ''));
        return codeMatch && bPhone === normPhone;
      });
      if (!matched) {
        return jsonResponse(
          { error: 'Pesanan tidak ditemukan atau nomor WhatsApp tidak cocok.' },
          404
        );
      }

      const randomHex = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
      const fileName = `${Date.now()}-${randomHex}.${ext}`;
      const objectKey = tid === 'default' ? `receipts/${fileName}` : `tenants/${tid}/receipts/${fileName}`;
      const cfg = await readIntegrationConfig(env, tid);
      const safeDomain = validateSafeHttpsUrl(cfg.r2PublicDomain);
      let uploadedUrl = safeDomain ? `${safeDomain}/${objectKey}` : `/api/media/r2/${objectKey}`;

      if (env.R2_BUCKET) {
        await env.R2_BUCKET.put(objectKey, toArrayBuffer(bytes), {
          httpMetadata: { contentType: 'image/webp' },
        });
      } else {
        const accountId = validateR2AccountId(cfg.r2AccountId);
        const bucketName = validateR2BucketName(cfg.r2BucketName);
        const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
        const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
        if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
          return jsonResponse(
            {
              error:
                'Storage R2 belum terhubung di Cloudflare Pages. Hubungkan binding R2_BUCKET atau atur kredensial R2 di Secrets.',
            },
            503
          );
        }
        const uploadRes = await executeR2SignedRequest({
          method: 'PUT',
          accountId,
          bucketName,
          objectKey,
          accessKeyId,
          secretAccessKey,
          contentType: 'image/webp',
          bodyBytes: bytes,
        });
        if (!uploadRes.ok) {
          return jsonResponse(
            { error: `Gagal mengunggah bukti transfer ke R2 (HTTP ${uploadRes.status}).` },
            502
          );
        }
      }

      const paymentSenderName = body.paymentSenderName
        ? String(body.paymentSenderName).trim().slice(0, 120)
        : matched.paymentSenderName;
      const selectedBankName = body.selectedBankName
        ? String(body.selectedBankName).trim().slice(0, 120)
        : matched.selectedBankName;

      const updatedRecord: Record<string, unknown> = {
        ...matched,
        paymentReceiptUrl: uploadedUrl,
        paymentReceiptDate: new Date().toISOString(),
        paymentSenderName,
        selectedBankName,
      };

      await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedRecord, tid)]);
      return jsonResponse(
        {
          ok: true,
          url: uploadedUrl,
          format: 'webp',
          contentType: 'image/webp',
          booking: updatedRecord,
          storage: 'cloudflare_r2',
        },
        201
      );
    }

    if (subPath === 'public/orders/submit-payment-proof' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database pesanan belum terhubung.' }, 503);
      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse({ error: 'Layanan studio ini sedang dinonaktifkan sementara.' }, 403);
      }
      const tid = domainTenant.id;
      const body = await parseJsonBody(request);
      const orderCode = String(body.orderCode || '').trim().toUpperCase();
      const normPhone = normalizeServerPhone(String(body.phone || ''));
      const safeReceiptUrl = sanitizeEdgeDisplayUrl(body.receiptUrl);
      if (!orderCode || !normPhone) {
        return jsonResponse({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' }, 400);
      }
      if (!safeReceiptUrl) {
        return jsonResponse({ error: 'Bukti pembayaran wajib diunggah terlebih dahulu.' }, 400);
      }

      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [bookingRows, cashRows, txRows, configRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(tid)}&select=profile`
        ).catch(() => []),
      ]);

      const bookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const matched = bookings.find((b) => {
        const candidates = [b.soCode, b.bookingCode, b.inCode, b.blCode]
          .filter(Boolean)
          .map((c) => String(c).trim().toUpperCase());
        const codeMatch = candidates.includes(orderCode);
        const bPhone = normalizeServerPhone(String(b.clientPhone || ''));
        return codeMatch && bPhone === normPhone;
      });
      if (!matched) {
        return jsonResponse({ error: 'Pesanan tidak ditemukan atau nomor WhatsApp tidak cocok.' }, 404);
      }

      const accounts = cashRows.map(mapRowToCashAccount);
      const requestedAccId = String(body.accountId || '').trim();
      const matchedAccount =
        accounts.find((a) => a.id === requestedAccId) ||
        accounts.find((a) => a.type === 'bank' && a.isActive !== false) ||
        accounts[0];

      const totalPrice = Math.max(0, Number(matched.totalPrice) || 0);
      const dpPaid = Math.max(0, Number(matched.dpPaid) || 0);
      const remaining = Math.max(0, totalPrice - dpPaid);
      const rawAmount = Number(body.amount) || 0;
      const amount = Math.max(
        1,
        Math.min(
          Math.max(remaining, totalPrice, 500000000),
          Math.round(rawAmount > 0 ? rawAmount : remaining || totalPrice)
        )
      );

      const methodRaw = String(body.method || 'Transfer Bank').trim();
      const payMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' =
        methodRaw === 'QRIS' ? 'QRIS' : methodRaw === 'Tunai' ? 'Tunai' : 'Transfer Bank';
      const categoryRaw = String(body.category || '').trim();
      const category: 'dp' | 'pelunasan' =
        categoryRaw === 'pelunasan' || (dpPaid > 0 && amount >= remaining) ? 'pelunasan' : 'dp';

      const senderName = String(body.senderName || '').trim().slice(0, 120) || undefined;
      const extraNotes = String(body.notes || '').trim().slice(0, 260);
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];
      const ym = todayStr.slice(0, 7).replace('-', '');
      const tCode = normalizeEdgeTenantCode(domainTenant.tenantCode) || '01';
      const existingTxs = txRows.map(mapRowToTx);
      const seqRegex =
        tCode === '01'
          ? new RegExp(`^BY(?:01)?${ym}(\\d{4,})$`)
          : new RegExp(`^BY${tCode}${ym}(\\d{4,})$`);
      let maxSeq = 0;
      for (const tx of existingTxs) {
        const m = String(tx.receiptCode || '').trim().match(seqRegex);
        if (m) {
          const seq = parseInt(m[1], 10);
          if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
      }
      const receiptCode = `BY${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
      const docCode = String(matched.inCode || matched.blCode || matched.soCode || matched.bookingCode || '');
      const randHex = Array.from(crypto.getRandomValues(new Uint8Array(3)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      const newTx: Record<string, unknown> = {
        id: `pay-client-${Date.now()}-${randHex}`,
        receiptCode,
        date: todayStr,
        bookingId: matched.id,
        clientCode: matched.clientCode || undefined,
        clientName: matched.clientName || undefined,
        invoiceCode: docCode || undefined,
        accountId: matchedAccount?.id || 'acc-bank-default',
        accountName: matchedAccount?.name || String(body.selectedBankName || 'Transfer Bank').slice(0, 120),
        direction: 'in',
        category,
        amount,
        method: payMethod,
        notes: extraNotes || `Bukti pembayaran dikirim oleh client (${docCode})`,
        createdAt: nowIso,
        verificationStatus: 'pending',
        receiptUrl: safeReceiptUrl,
        senderName,
        submittedBy: 'client',
      };

      const updatedBooking: Record<string, unknown> = {
        ...matched,
        paymentReceiptUrl: safeReceiptUrl,
        paymentReceiptDate: nowIso,
        paymentSenderName: senderName || matched.paymentSenderName,
        selectedBankName: newTx.accountName,
      };

      await Promise.all([
        sbUpsert(sb.url, sb.serviceKey, 'mua_payment_transactions', [mapTxToRow(newTx, tid)]),
        sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedBooking, tid)]),
      ]);

      let ownerNotified = false;
      try {
        const profileVal =
          configRows[0]?.profile && typeof configRows[0].profile === 'object'
            ? (configRows[0].profile as Record<string, unknown>)
            : {};
        const ownerPhone = normalizeServerPhone(
          String(profileVal.ownerNotificationPhone || profileVal.whatsappNumber || '')
        );
        if (ownerPhone) {
          const atelierName = String(profileVal.atelierName || domainTenant.name || 'Studio');
          const formattedAmount = `Rp ${amount.toLocaleString('id-ID')}`;
          const waMsg = [
            `*Notifikasi Bukti Pembayaran Baru* — ${atelierName}`,
            '',
            `Kode SO / Ref: ${docCode}`,
            `Kode Bukti: ${receiptCode}`,
            `Client: ${String(matched.clientName || '-')}`,
            `Nominal: ${formattedAmount} (${category === 'pelunasan' ? 'Pelunasan' : 'DP'})`,
            senderName ? `Pengirim: ${senderName}` : null,
            `Metode: ${payMethod} (${String(newTx.accountName)})`,
            `Status: *Pending Verifikasi*`,
            '',
            'Mohon buka Dashboard > Pembayaran & Kas > Terima Pembayaran untuk memverifikasi bukti transfer ini.',
          ]
            .filter((line) => line !== null)
            .join('\n');
          const fonnteRes = await sendFonnteEdgeMessage(env, ownerPhone, waMsg, tid);
          ownerNotified = Boolean(fonnteRes.status);
        }
      } catch {
        ownerNotified = false;
      }

      return jsonResponse(
        {
          ok: true,
          transaction: {
            id: newTx.id,
            receiptCode: newTx.receiptCode,
            date: newTx.date,
            amount: newTx.amount,
            method: newTx.method,
            category: newTx.category,
            accountName: newTx.accountName,
            verificationStatus: 'pending',
            receiptUrl: safeReceiptUrl,
            senderName,
            createdAt: nowIso,
          },
          booking: updatedBooking,
          ownerNotified,
        },
        201
      );
    }

    if (subPath === 'public/media/upload' && method === 'POST') {
      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse({ error: 'Layanan studio ini sedang dinonaktifkan sementara.' }, 403);
      }
      const tid = domainTenant.id;
      const body = await parseJsonBody(request);
      const requestedFolder = sanitizeFolder(body.folder);
      const folder = requestedFolder === 'receipts' ? 'receipts' : 'checkout';

      const contentType = String(body.contentType || '').trim().toLowerCase();
      const ext = getAllowedPublicMimeExtension(contentType);
      if (!ext || contentType !== 'image/webp') {
        return jsonResponse(
          { error: 'Setiap gambar yang diunggah wajib dikonversi ke format WebP terlebih dahulu sebelum disimpan ke R2.' },
          400
        );
      }

      const rawBase64 = String(body.base64Data || '');
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!cleanBase64) return jsonResponse({ error: 'Konten gambar kosong.' }, 400);

      const bytes = base64ToUint8Array(cleanBase64);
      if (bytes.length === 0 || bytes.length > 6 * 1024 * 1024) {
        return jsonResponse(
          { error: 'Ukuran file gambar tidak valid atau melebihi batas maksimum 6 MB.' },
          400
        );
      }
      if (!isValidWebpBinary(bytes)) {
        return jsonResponse(
          { error: 'File yang dikirim bukan binary WebP yang valid. Pastikan gambar dikonversi ke WebP sebelum diunggah ke R2.' },
          400
        );
      }

      const randomHex = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
      const fileName = `${Date.now()}-${randomHex}.${ext}`;
      const objectKey = tid === 'default' ? `${folder}/${fileName}` : `tenants/${tid}/${folder}/${fileName}`;
      const cfg = await readIntegrationConfig(env, tid);
      const safeDomain = validateSafeHttpsUrl(cfg.r2PublicDomain);
      const publicUrl = safeDomain ? `${safeDomain}/${objectKey}` : `/api/media/r2/${objectKey}`;

      if (env.R2_BUCKET) {
        await env.R2_BUCKET.put(objectKey, toArrayBuffer(bytes), {
          httpMetadata: { contentType: 'image/webp' },
        });
        return jsonResponse(
          {
            ok: true,
            url: publicUrl,
            key: objectKey,
            format: 'webp',
            contentType: 'image/webp',
            storage: 'cloudflare_r2',
          },
          201
        );
      }

      const accountId = validateR2AccountId(cfg.r2AccountId);
      const bucketName = validateR2BucketName(cfg.r2BucketName);
      const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
      const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
      if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
        return jsonResponse(
          {
            error:
              'Storage Cloudflare R2 belum terhubung di Cloudflare Pages. Hubungkan binding R2_BUCKET atau atur kredensial R2 di Secrets.',
          },
          503
        );
      }

      const uploadRes = await executeR2SignedRequest({
        method: 'PUT',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
        contentType: 'image/webp',
        bodyBytes: bytes,
      });

      if (!uploadRes.ok) {
        return jsonResponse(
          { error: `Gagal mengunggah gambar ke Cloudflare R2 (HTTP ${uploadRes.status}).` },
          502
        );
      }

      return jsonResponse(
        {
          ok: true,
          url: publicUrl,
          key: objectKey,
          format: 'webp',
          contentType: 'image/webp',
          storage: 'cloudflare_r2',
        },
        201
      );
    }

    if (subPath === 'public/reviews' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database server belum dikonfigurasi.' }, 503);
      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse({ error: 'Layanan studio ini sedang dinonaktifkan sementara.' }, 403);
      }
      const tid = domainTenant.id;
      const body = await parseJsonBody(request);
      const review = body.review as Record<string, unknown> | undefined;
      if (
        !review ||
        typeof review !== 'object' ||
        !String(review.clientName || '').trim() ||
        !String(review.comment || '').trim()
      ) {
        return jsonResponse({ error: 'Data ulasan tidak lengkap.' }, 400);
      }

      const reviewRandHex = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
      const sanitizedReview: Record<string, unknown> = {
        id: `review-${Date.now()}-${reviewRandHex}`,
        clientName: String(review.clientName).trim().slice(0, 100),
        eventType: String(review.eventType || 'Layanan Rias').trim().slice(0, 80),
        rating: Math.min(5, Math.max(1, Number(review.rating || 5))),
        comment: String(review.comment).trim().slice(0, 1000),
        eventDate: review.eventDate ? String(review.eventDate).trim().slice(0, 20) : '',
        clientPhoto: sanitizeEdgeDisplayUrl(review.clientPhoto),
        isPublished: true,
        createdAt: new Date().toISOString(),
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_reviews', [mapReviewToRow(sanitizedReview, tid)]);
      return jsonResponse({ ok: true }, 201);
    }

    // 4. INTEGRATIONS CONFIG
    if (subPath === 'integrations/status' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const tid = auth.effectiveTenantId || 'default';
      const isSuperAdmin = auth.user.role === 'Super Admin';
      const cfg = await readIntegrationConfig(env, tid);
      return jsonResponse({
        env: isSuperAdmin ? await getEnvDiagnostics(env, tid) : undefined,
        config: isSuperAdmin
          ? cfg
          : {
              ...cfg,
              supabaseUrl: '',
              supabaseAnonKey: '',
              r2AccountId: '',
              r2BucketName: '',
              r2PublicDomain: '',
            },
      });
    }

    if (subPath === 'integrations/config' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const tid = auth.effectiveTenantId || 'default';
      const isSuperAdmin = auth.user.role === 'Super Admin';
      const body = await parseJsonBody(request);
      const rawSupabaseUrl =
        isSuperAdmin && body.supabaseUrl !== undefined
          ? String(body.supabaseUrl).trim()
          : undefined;
      if (rawSupabaseUrl && !validateSafeHttpsUrl(rawSupabaseUrl)) {
        return jsonResponse(
          { error: 'Supabase URL harus menggunakan HTTPS publik yang valid.' },
          400
        );
      }
      const rawR2AccountId =
        isSuperAdmin && body.r2AccountId !== undefined
          ? String(body.r2AccountId).trim()
          : undefined;
      if (rawR2AccountId && !validateR2AccountId(rawR2AccountId)) {
        return jsonResponse({ error: 'Format Cloudflare Account ID tidak valid.' }, 400);
      }
      const rawR2Bucket =
        isSuperAdmin && body.r2BucketName !== undefined
          ? String(body.r2BucketName).trim().toLowerCase()
          : undefined;
      if (rawR2Bucket && !validateR2BucketName(rawR2Bucket)) {
        return jsonResponse({ error: 'Format nama R2 Bucket tidak valid.' }, 400);
      }
      const rawR2Domain =
        isSuperAdmin && body.r2PublicDomain !== undefined
          ? String(body.r2PublicDomain).trim()
          : undefined;
      if (rawR2Domain && !validateSafeHttpsUrl(rawR2Domain)) {
        return jsonResponse(
          { error: 'R2 Public Domain harus berupa URL HTTPS publik yang valid.' },
          400
        );
      }

      const rawFonnteToken =
        typeof body.fonnteToken === 'string' ? body.fonnteToken.trim() : undefined;
      const clearFonnteToken = body.clearFonnteToken === true;

      const updated = await writeIntegrationConfig(
        env,
        {
          supabaseUrl: rawSupabaseUrl,
          supabaseAnonKey:
            isSuperAdmin && body.supabaseAnonKey !== undefined
              ? String(body.supabaseAnonKey).trim()
              : undefined,
          supabaseSyncEnabled:
            isSuperAdmin && body.supabaseSyncEnabled !== undefined
              ? Boolean(body.supabaseSyncEnabled)
              : undefined,
          r2AccountId: rawR2AccountId,
          r2BucketName: rawR2Bucket,
          r2PublicDomain: rawR2Domain,
          autoSendConfirmation:
            body.autoSendConfirmation !== undefined ? Boolean(body.autoSendConfirmation) : undefined,
          autoSendReminderH3:
            body.autoSendReminderH3 !== undefined ? Boolean(body.autoSendReminderH3) : undefined,
          autoSendReminderH1:
            body.autoSendReminderH1 !== undefined ? Boolean(body.autoSendReminderH1) : undefined,
          messageTemplates:
            body.messageTemplates && typeof body.messageTemplates === 'object'
              ? (body.messageTemplates as Partial<MessageTemplatesMap>)
              : undefined,
          changelogs:
            Array.isArray(body.changelogs) && isSuperAdmin
              ? (body.changelogs as EdgeChangelogEntry[])
              : undefined,
          fonnteToken: rawFonnteToken && rawFonnteToken.length > 0 ? rawFonnteToken : undefined,
          clearFonnteToken,
        },
        tid
      );

      return jsonResponse({
        ok: true,
        config: isSuperAdmin
          ? updated
          : {
              ...updated,
              supabaseUrl: '',
              supabaseAnonKey: '',
              r2AccountId: '',
              r2BucketName: '',
              r2PublicDomain: '',
            },
        env: isSuperAdmin ? await getEnvDiagnostics(env, tid) : undefined,
      });
    }

    // 5. FONNTE SERVER PROXY (PER-TENANT TOKEN WITH PROVIDER FALLBACK)
    if (subPath === 'fonnte/test' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const tid = auth.effectiveTenantId || 'default';
      const result = await testFonnteEdgeDevice(env, tid);
      return jsonResponse(result, result.status ? 200 : 400);
    }

    if (subPath === 'fonnte/send' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const body = await parseJsonBody(request);
      const targetPhone = String(body.targetPhone || '').trim();
      const message = String(body.message || '').trim();
      if (!targetPhone || !message) {
        return jsonResponse(
          { status: false, message: 'Nomor WhatsApp tujuan dan isi pesan wajib diisi.' },
          400
        );
      }
      const tid = auth.effectiveTenantId || 'default';
      const result = await sendFonnteEdgeMessage(env, targetPhone, message, tid);
      return jsonResponse(result, result.status ? 200 : 400);
    }

    const verifyMatch = subPath.match(/^payments\/([^/]+)\/verify$/);
    if (verifyMatch && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database belum terhubung di server.' }, 503);

      const tid = auth.effectiveTenantId || 'default';
      const txId = decodeURIComponent(verifyMatch[1]);
      const body = await parseJsonBody(request);
      const action = String(body.action || '').trim().toLowerCase();
      if (!txId || (action !== 'verify' && action !== 'reject')) {
        return jsonResponse({ error: 'ID transaksi dan aksi (verify/reject) wajib valid.' }, 400);
      }
      const rejectionReason =
        action === 'reject'
          ? String(body.rejectionReason || '').trim().slice(0, 300) ||
            'Bukti transfer tidak sesuai atau belum terbaca.'
          : undefined;

      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [txRows, bookingRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
      ]);
      const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
      const targetIdx = allTxs.findIndex((t) => String(t.id) === txId);
      if (targetIdx === -1) {
        return jsonResponse({ error: 'Transaksi pembayaran tidak ditemukan.' }, 404);
      }

      const nowIso = new Date().toISOString();
      const updatedTx: Record<string, unknown> = {
        ...allTxs[targetIdx],
        verificationStatus: action === 'verify' ? 'verified' : 'rejected',
        verifiedBy: auth.user.name || auth.user.username || 'Admin',
        verifiedAt: nowIso,
        rejectionReason,
      };
      allTxs[targetIdx] = updatedTx;

      await sbUpsert(sb.url, sb.serviceKey, 'mua_payment_transactions', [mapTxToRow(updatedTx, tid)]);

      let updatedBooking: Record<string, unknown> | undefined;
      if (updatedTx.bookingId) {
        const bookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
        const matchedBooking = bookings.find(
          (b) => String(b.id) === String(updatedTx.bookingId)
        );
        if (matchedBooking) {
          const verifiedIncomingTotal = allTxs
            .filter(
              (t) =>
                t.direction === 'in' &&
                String(t.bookingId || '') === String(matchedBooking.id) &&
                (!t.verificationStatus || t.verificationStatus === 'verified')
            )
            .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

          const totalPrice = Math.max(0, Number(matchedBooking.totalPrice) || 0);
          const nextPaymentStatus =
            verifiedIncomingTotal >= totalPrice && totalPrice > 0
              ? 'paid_in_full'
              : verifiedIncomingTotal > 0
              ? 'dp_paid'
              : 'unpaid';

          updatedBooking = {
            ...matchedBooking,
            dpPaid: verifiedIncomingTotal,
            paymentStatus: nextPaymentStatus,
          };
          await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedBooking, tid)]);
        }
      }

      return jsonResponse({ ok: true, transaction: updatedTx, booking: updatedBooking });
    }

    // 6. CLOUDFLARE R2 MEDIA ROUTES (SUPPORTS NATIVE BINDING OR S3 SIGV4)
    if (subPath === 'r2/test' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat menguji koneksi R2.' }, 403);
      }

      if (env.R2_BUCKET) {
        await env.R2_BUCKET.list({ limit: 1 });
        return jsonResponse({
          success: true,
          message:
            'Koneksi R2 Binding Cloudflare Pages aktif dan siap menyimpan seluruh unggahan media secara permanen!',
        });
      }

      const tid = auth.effectiveTenantId || 'default';
      const body = await parseJsonBody(request);
      const cfg = await readIntegrationConfig(env, tid);
      const accountId = validateR2AccountId(String(body.r2AccountId || cfg.r2AccountId || ''));
      const bucketName = validateR2BucketName(
        String(body.r2BucketName || cfg.r2BucketName || '').toLowerCase()
      );
      if (!accountId || !bucketName) {
        return jsonResponse(
          {
            success: false,
            message: 'Cloudflare Account ID dan R2 Bucket Name harus diisi dengan format yang valid.',
          },
          400
        );
      }

      const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
      const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
      if (!accessKeyId || !secretAccessKey) {
        return jsonResponse(
          {
            success: false,
            message:
              'Aktifkan R2 Bucket Binding ("R2_BUCKET") di Settings Cloudflare Pages, atau tambahkan R2_ACCESS_KEY_ID & R2_SECRET_ACCESS_KEY di Secrets.',
          },
          400
        );
      }

      const result = await executeR2SignedRequest({
        method: 'GET',
        accountId,
        bucketName,
        queryParams: { 'list-type': '2', 'max-keys': '1' },
        accessKeyId,
        secretAccessKey,
      });

      if (result.ok) {
        return jsonResponse({
          success: true,
          message: `Koneksi ke Cloudflare R2 bucket "${bucketName}" berhasil!`,
        });
      }
      return jsonResponse(
        {
          success: false,
          message: `Cloudflare R2 merespon HTTP ${result.status}. Periksa kembali Account ID, Bucket Name, dan R2 API Token.`,
        },
        400
      );
    }

    if (subPath === 'media/upload' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      const body = await parseJsonBody(request);
      const folder = sanitizeFolder(body.folder);

      if (auth.user.role === 'Client' && folder !== 'receipts') {
        return jsonResponse(
          { error: 'Akun Client hanya diizinkan mengunggah foto bukti pembayaran.' },
          403
        );
      }

      const contentType = String(body.contentType || '').trim().toLowerCase();
      const ext = getAllowedMimeExtension(contentType);
      if (!ext || contentType !== 'image/webp') {
        return jsonResponse(
          { error: 'Setiap gambar yang diunggah wajib dikonversi ke format WebP terlebih dahulu sebelum disimpan ke R2.' },
          400
        );
      }

      const rawBase64 = String(body.base64Data || '');
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!cleanBase64) return jsonResponse({ error: 'Konten gambar kosong.' }, 400);

      const bytes = base64ToUint8Array(cleanBase64);
      if (bytes.length === 0 || bytes.length > 8 * 1024 * 1024) {
        return jsonResponse(
          { error: 'Ukuran file gambar tidak valid atau melebihi batas 8 MB.' },
          400
        );
      }
      if (!isValidWebpBinary(bytes)) {
        return jsonResponse(
          { error: 'File yang dikirim bukan binary WebP yang valid. Pastikan gambar dikonversi ke WebP sebelum diunggah ke R2.' },
          400
        );
      }

      const tid = auth.effectiveTenantId || 'default';
      const randomHex = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
      const fileName = `${Date.now()}-${randomHex}.${ext}`;
      const objectKey = tid === 'default' ? `${folder}/${fileName}` : `tenants/${tid}/${folder}/${fileName}`;
      const cfg = await readIntegrationConfig(env, tid);
      const safeDomain = validateSafeHttpsUrl(cfg.r2PublicDomain);
      const publicUrl = safeDomain ? `${safeDomain}/${objectKey}` : `/api/media/r2/${objectKey}`;

      if (env.R2_BUCKET) {
        await env.R2_BUCKET.put(objectKey, toArrayBuffer(bytes), {
          httpMetadata: { contentType: 'image/webp' },
        });
        return jsonResponse(
          {
            ok: true,
            url: publicUrl,
            key: objectKey,
            format: 'webp',
            contentType: 'image/webp',
            storage: 'cloudflare_r2',
          },
          201
        );
      }

      const accountId = validateR2AccountId(cfg.r2AccountId);
      const bucketName = validateR2BucketName(cfg.r2BucketName);
      const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
      const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
      if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
        return jsonResponse(
          {
            error:
              'Storage R2 belum terhubung di Cloudflare Pages. Hubungkan binding R2_BUCKET atau atur kredensial R2 di Secrets.',
          },
          503
        );
      }

      const uploadRes = await executeR2SignedRequest({
        method: 'PUT',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
        contentType: 'image/webp',
        bodyBytes: bytes,
      });

      if (!uploadRes.ok) {
        return jsonResponse({ error: `Gagal mengunggah ke R2 (HTTP ${uploadRes.status}).` }, 502);
      }

      return jsonResponse(
        {
          ok: true,
          url: publicUrl,
          key: objectKey,
          format: 'webp',
          contentType: 'image/webp',
          storage: 'cloudflare_r2',
        },
        201
      );
    }

    if (subPath.startsWith('media/r2/') && method === 'GET') {
      const rest = subPath.slice('media/r2/'.length).split('/');
      let targetTid = 'default';
      let folderRaw = '';
      let filename = '';
      if (rest.length === 4 && rest[0] === 'tenants') {
        targetTid = sanitizeTenantId(rest[1]);
        folderRaw = rest[2] || '';
        filename = rest[3] || '';
      } else if (rest.length === 2) {
        folderRaw = rest[0] || '';
        filename = rest[1] || '';
      } else {
        return jsonResponse({ error: 'Path media tidak valid.' }, 400);
      }

      const folder = sanitizeFolder(folderRaw);
      if (!/^[a-zA-Z0-9._-]{4,120}$/.test(filename) || filename.includes('..')) {
        return jsonResponse({ error: 'Nama file tidak valid.' }, 400);
      }
      const objectKey =
        targetTid !== 'default' ? `tenants/${targetTid}/${folder}/${filename}` : `${folder}/${filename}`;

      if (env.R2_BUCKET) {
        const obj = await env.R2_BUCKET.get(objectKey);
        if (!obj) return jsonResponse({ error: 'Media tidak ditemukan.' }, 404);
        const contentType = obj.httpMetadata?.contentType || 'application/octet-stream';
        const headers = new Headers({
          'Content-Type': contentType,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=31536000, immutable',
        });
        if (contentType.includes('svg')) {
          headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
        }
        return withSecurityHeaders(new Response(await obj.arrayBuffer(), { status: 200, headers }));
      }

      const cfg = await readIntegrationConfig(env, targetTid);
      const accountId = validateR2AccountId(cfg.r2AccountId);
      const bucketName = validateR2BucketName(cfg.r2BucketName);
      const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
      const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
      if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
        return jsonResponse({ error: 'Media R2 belum dikonfigurasi.' }, 404);
      }

      const result = await executeR2SignedRequest({
        method: 'GET',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
      });
      if (!result.ok) return jsonResponse({ error: 'Media tidak ditemukan di R2.' }, 404);
      const headers = new Headers({
        'Content-Type': result.contentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      });
      if (result.contentType.includes('svg')) {
        headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      }
      return withSecurityHeaders(new Response(result.bodyBuffer, { status: 200, headers }));
    }

    if (subPath.startsWith('media/r2/') && method === 'DELETE') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses untuk menghapus media R2.' }, 403);
      }

      const rest = subPath.slice('media/r2/'.length).split('/');
      let targetTid = 'default';
      let folderRaw = '';
      let filename = '';
      if (rest.length === 4 && rest[0] === 'tenants') {
        targetTid = sanitizeTenantId(rest[1]);
        folderRaw = rest[2] || '';
        filename = rest[3] || '';
      } else if (rest.length === 2) {
        folderRaw = rest[0] || '';
        filename = rest[1] || '';
      } else {
        return jsonResponse({ error: 'Path media tidak valid.' }, 400);
      }

      const effectiveTid = auth.effectiveTenantId || 'default';
      if (auth.user.role !== 'Super Admin' && targetTid !== effectiveTid) {
        return jsonResponse({ error: 'Anda tidak memiliki akses ke media studio lain.' }, 403);
      }

      const folder = sanitizeFolder(folderRaw);
      if (!/^[a-zA-Z0-9._-]{4,120}$/.test(filename) || filename.includes('..')) {
        return jsonResponse({ error: 'Nama file tidak valid.' }, 400);
      }
      const objectKey =
        targetTid !== 'default' ? `tenants/${targetTid}/${folder}/${filename}` : `${folder}/${filename}`;

      if (env.R2_BUCKET) {
        await env.R2_BUCKET.delete(objectKey);
        return jsonResponse({ ok: true, key: objectKey });
      }

      const cfg = await readIntegrationConfig(env, targetTid);
      const accountId = validateR2AccountId(cfg.r2AccountId);
      const bucketName = validateR2BucketName(cfg.r2BucketName);
      const accessKeyId = String(env.R2_ACCESS_KEY_ID || '').trim();
      const secretAccessKey = String(env.R2_SECRET_ACCESS_KEY || '').trim();
      if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
        return jsonResponse({ error: 'Storage R2 belum dikonfigurasi.' }, 503);
      }

      const delRes = await executeR2SignedRequest({
        method: 'DELETE',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
      });
      if (!delRes.ok && delRes.status !== 204 && delRes.status !== 404) {
        return jsonResponse({ error: `Gagal menghapus objek R2 (HTTP ${delRes.status}).` }, 502);
      }
      return jsonResponse({ ok: true, key: objectKey });
    }

    // 7. SUPABASE MANAGEMENT ROUTES (Super Admin only; service role key strictly pinned to env.SUPABASE_URL)
    if (subPath === 'supabase/test' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat menguji koneksi Supabase.' }, 403);
      }
      const body = await parseJsonBody(request);
      const serverCreds = getSupabaseServerCreds(env);
      const requestedRawUrl = String(body.supabaseUrl || '').trim();
      const requestedSafeUrl = requestedRawUrl ? validateSafeHttpsUrl(requestedRawUrl) : null;
      const isMatchingEnvUrl =
        Boolean(serverCreds) && (!requestedSafeUrl || requestedSafeUrl === serverCreds!.url);

      const safeUrl = isMatchingEnvUrl ? serverCreds!.url : requestedSafeUrl;
      const usingServiceRole = Boolean(isMatchingEnvUrl && serverCreds?.serviceKey);
      const apiKey = usingServiceRole
        ? serverCreds!.serviceKey
        : String(body.supabaseAnonKey || '').trim();

      if (!safeUrl || !apiKey) {
        return jsonResponse(
          {
            success: false,
            message: usingServiceRole
              ? 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum lengkap di Secrets.'
              : 'Untuk menguji URL Supabase berbeda dari environment server, wajib sertakan Anon Key (Service Role Key tidak pernah dikirim ke URL eksternal).',
          },
          400
        );
      }

      const tables = await Promise.all(
        SUPABASE_ALL_TABLES.map(async (table) => {
          try {
            const res = await fetch(`${safeUrl}/rest/v1/${table}?select=*&limit=1`, {
              method: 'GET',
              headers: sbHeaders(apiKey),
            });
            if (res.ok) return { table, exists: true };
            const txt = await res.text();
            return { table, exists: false, error: `HTTP ${res.status}: ${txt.slice(0, 120)}` };
          } catch (err: unknown) {
            return {
              table,
              exists: false,
              error: err instanceof Error ? err.message : 'Request failed',
            };
          }
        })
      );

      const missing = tables.filter((t) => !t.exists);
      return jsonResponse({
        success: missing.length === 0,
        message:
          missing.length === 0
            ? `Koneksi Supabase aktif dan seluruh ${tables.length} tabel database siap digunakan.`
            : `${missing.length} tabel belum tersedia atau belum dapat diakses (${missing.map((m) => m.table).join(', ')}). Jalankan Script SQL Schema di Supabase SQL Editor.`,
        tables,
        usingServiceRole,
      });
    }

    if (subPath === 'supabase/push' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat melakukan push database.' }, 403);
      }
      const tid = auth.effectiveTenantId || 'default';
      const body = await parseJsonBody(request);
      const serverCreds = getSupabaseServerCreds(env);
      if (!serverCreds) {
        return jsonResponse(
          {
            success: false,
            message: 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset di Secrets Cloudflare Pages.',
          },
          400
        );
      }
      const snapshot = (body.data && typeof body.data === 'object'
        ? body.data
        : {}) as Record<string, unknown>;
      const counts = await pushPayloadToSupabase(
        serverCreds.url,
        serverCreds.serviceKey,
        snapshot,
        tid
      );
      return jsonResponse({
        success: true,
        message: 'Seluruh data berhasil disinkronkan ke database Supabase.',
        counts,
      });
    }

    if (subPath === 'supabase/pull' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat melakukan pull database.' }, 403);
      }
      const tid = auth.effectiveTenantId || 'default';
      const serverCreds = getSupabaseServerCreds(env);
      if (!serverCreds) {
        return jsonResponse(
          {
            success: false,
            message: 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset di Secrets Cloudflare Pages.',
          },
          400
        );
      }
      const data = await pullAllFromSupabase(serverCreds.url, serverCreds.serviceKey, tid);
      return jsonResponse({
        success: true,
        message: 'Data berhasil ditarik langsung dari database Supabase.',
        data,
      });
    }

    return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
  } catch (err: unknown) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server Cloudflare.',
      },
      500
    );
  }
}
