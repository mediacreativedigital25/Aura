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

const PRIMARY_PLATFORM_DOMAIN = 'aura.zyvora.my.id';

const DEFAULT_TENANT_RECORD: TenantServerRecord = {
  id: 'default',
  tenantCode: '01',
  slug: 'default',
  name: 'Aura Atelier Makeup',
  domains: [PRIMARY_PLATFORM_DOMAIN],
  primaryDomain: PRIMARY_PLATFORM_DOMAIN,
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

interface EdgeDocumentStyleTemplate {
  preset: 'classic' | 'modern' | 'editorial' | 'compact';
  paperSize: 'a4' | 'a5' | 'thermal80';
  accentColor: string;
  fontFamily: 'sans' | 'serif' | 'dm' | 'mono';
  headerLayout: 'split' | 'centered' | 'minimal';
  showLogo: boolean;
  customLogoUrl?: string;
  headerSubtitle?: string;
  headerNote?: string;
  showStamp: boolean;
  stampUrl?: string;
  stampLabel?: string;
  showSignature: boolean;
  signatureUrl?: string;
  signerName?: string;
  signerTitle?: string;
  footerNote?: string;
  showBankDetails: boolean;
  showTerms: boolean;
  showLineItemNotes: boolean;
}

interface EdgeGlobalDocumentTemplatesConfig {
  invoice: EdgeDocumentStyleTemplate;
  financialReport: EdgeDocumentStyleTemplate;
  updatedAt?: string;
  updatedBy?: string;
}

interface EdgeTenantDocumentTemplatesOverride {
  useCustomInvoice?: boolean;
  invoice?: Partial<EdgeDocumentStyleTemplate>;
  useCustomFinancialReport?: boolean;
  financialReport?: Partial<EdgeDocumentStyleTemplate>;
  updatedAt?: string;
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
  documentTemplatesOverride: EdgeTenantDocumentTemplatesOverride;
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

function compareEdgeVersionsDesc(a: string, b: string): number {
  const parse = (v: string): [number, number, number] => {
    const m = String(v || '').trim().toUpperCase().match(/V?\s*(\d+)\.(\d+)\.(\d+)/i);
    if (!m) return [0, 0, 0];
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  };
  const [aMaj, aMin, aPatch] = parse(a);
  const [bMaj, bMin, bPatch] = parse(b);
  if (aMaj !== bMaj) return bMaj - aMaj;
  if (aMin !== bMin) return bMin - aMin;
  return bPatch - aPatch;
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
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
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

const SUPABASE_ALL_TABLES = [
  ...SUPABASE_CORE_TABLES,
  'mua_users',
  'mua_tenants',
  'mua_password_resets',
];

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

function isCrossSiteEdgeRequest(request: Request): boolean {
  const fetchSite = String(request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  return fetchSite === 'cross-site';
}

function buildSessionCookieHeader(
  token: string,
  isHttps: boolean,
  maxAgeSec: number,
  isCrossSite = false
): string {
  const useCrossSite = isHttps && isCrossSite;
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    isHttps ? 'Secure' : '',
    useCrossSite ? 'SameSite=None' : 'SameSite=Lax',
    useCrossSite ? 'Partitioned' : '',
  ].filter(Boolean);
  return attrs.join('; ');
}

function buildClearSessionCookieHeaders(): string[] {
  const base = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  return [
    `${base}; SameSite=Lax`,
    `${base}; Secure; SameSite=Lax`,
    `${base}; Secure; SameSite=None`,
    `${base}; Secure; SameSite=None; Partitioned`,
  ];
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

function isValidImageBinary(bytes: Uint8Array, contentType: string): boolean {
  const clean = contentType.split(';')[0].trim().toLowerCase();
  if (clean === 'image/webp') return isValidWebpBinary(bytes);
  if (clean === 'image/jpeg') {
    return (
      Boolean(bytes) &&
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }
  if (clean === 'image/png') {
    return (
      Boolean(bytes) &&
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return false;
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

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_REQUESTS_PER_HOUR = 5;

function generateOtpCodeEdge(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / 900000) * 900000;
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return String(100000 + (value % 900000));
}

function generateResetTokenEdge(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hashOtpSecretEdge(value: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = bytesToHex(saltBytes);
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(saltHex)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, toArrayBuffer(textEncoder.encode(value)));
  return `${saltHex}:${bytesToHex(new Uint8Array(sig))}`;
}

async function verifyOtpSecretEdge(value: string, stored: string): Promise<boolean> {
  if (!stored || !stored.includes(':')) return false;
  const [saltHex, savedHex] = stored.split(':');
  if (!saltHex || !savedHex) return false;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(textEncoder.encode(saltHex)),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, toArrayBuffer(textEncoder.encode(value)));
    return constantTimeEqual(new Uint8Array(sig), hexToBytes(savedHex));
  } catch {
    return false;
  }
}

function matchesEdgeUserIdentifier(u: StoredUser, rawIdentifier: string): boolean {
  const lower = rawIdentifier.trim().toLowerCase();
  if (!lower) return false;
  if (String(u.email || '').toLowerCase() === lower || String(u.username || '').toLowerCase() === lower) {
    return true;
  }
  const normInput = normalizeServerPhone(rawIdentifier);
  const normUser = normalizeServerPhone(String(u.whatsapp || ''));
  return normInput.length >= 9 && normUser.length >= 9 && normInput === normUser;
}

function isMissingResetTableErrorEdge(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /mua_password_resets/i.test(msg) && /does not exist|404|PGRST205|schema cache/i.test(msg);
}

async function markUserResetsUsedEdge(
  sbUrl: string,
  serviceKey: string,
  userId: string,
  nowIso: string
): Promise<void> {
  const res = await fetch(
    `${sbUrl}/rest/v1/mua_password_resets?user_id=eq.${encodeURIComponent(userId)}&used_at=is.null`,
    {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ used_at: nowIso }),
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Supabase patch mua_password_resets HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
}

async function updateResetRowByIdEdge(
  sbUrl: string,
  serviceKey: string,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  const res = await fetch(
    `${sbUrl}/rest/v1/mua_password_resets?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Supabase patch mua_password_resets HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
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
    name: String(row.name || 'Mitra Bisnis').trim(),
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
    const withDefault = (
      rawList.some((t) => t.id === 'default') ? rawList : [DEFAULT_TENANT_RECORD, ...rawList]
    ).map((t) => {
      if (t.id !== 'default') return t;
      const hasPrimary = Boolean(t.primaryDomain);
      const nextPrimary = hasPrimary ? t.primaryDomain : PRIMARY_PLATFORM_DOMAIN;
      const nextDomains = Array.isArray(t.domains) ? [...t.domains] : [];
      if (nextPrimary && !nextDomains.includes(nextPrimary)) {
        nextDomains.unshift(nextPrimary);
      }
      return { ...t, primaryDomain: nextPrimary, domains: nextDomains };
    });
    return attachDeterministicEdgeTenantCodes(withDefault, storedCodes);
  } catch {
    return attachDeterministicEdgeTenantCodes([DEFAULT_TENANT_RECORD], storedCodes);
  }
}

type EdgeTenantMatchKind =
  | 'exact_id'
  | 'exact_slug'
  | 'exact_domain'
  | 'subdomain'
  | 'platform_default'
  | 'unknown_slug'
  | 'unregistered';

interface EdgeTenantMatchResult {
  tenant: TenantServerRecord;
  isRegistered: boolean;
  isUnknownSlug: boolean;
  matchKind: EdgeTenantMatchKind;
}

function isTrustedPlatformHostEdge(rawHost: string, env: PagesEnv): boolean {
  const cleanHost = String(rawHost || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
  if (!cleanHost) return false;
  if (
    cleanHost === 'localhost' ||
    cleanHost === '127.0.0.1' ||
    cleanHost === '[::1]' ||
    cleanHost === '::1'
  ) {
    return true;
  }
  if (cleanHost === PRIMARY_PLATFORM_DOMAIN || cleanHost === `www.${PRIMARY_PLATFORM_DOMAIN}`) {
    return true;
  }
  if (cleanHost.endsWith('.run.app') || cleanHost.endsWith('.pages.dev')) {
    return true;
  }
  const appUrlRaw = String(env.APP_URL || '').trim();
  if (appUrlRaw) {
    try {
      const appHost = new URL(appUrlRaw).hostname.toLowerCase();
      if (cleanHost === appHost || cleanHost === `www.${appHost}`) {
        return true;
      }
    } catch {
      // ignore invalid APP_URL
    }
  }
  return false;
}

async function resolveTenantMatchByEdgeRequest(params: {
  env: PagesEnv;
  host?: string;
  slugOverride?: string;
  tenantIdOverride?: string;
}): Promise<EdgeTenantMatchResult> {
  const tenants = await listTenantsFromEdgeDb(params.env);
  const defaultTenant = tenants.find((t) => t.id === 'default') || DEFAULT_TENANT_RECORD;

  if (params.tenantIdOverride) {
    const tid = sanitizeTenantId(params.tenantIdOverride);
    const matched = tenants.find((t) => t.id === tid);
    if (matched) {
      return {
        tenant: matched,
        isRegistered: true,
        isUnknownSlug: false,
        matchKind: 'exact_id',
      };
    }
    return {
      tenant: defaultTenant,
      isRegistered: false,
      isUnknownSlug: true,
      matchKind: 'unknown_slug',
    };
  }

  if (params.slugOverride) {
    const slug = sanitizeTenantId(params.slugOverride);
    if (!slug) {
      return {
        tenant: defaultTenant,
        isRegistered: false,
        isUnknownSlug: true,
        matchKind: 'unknown_slug',
      };
    }
    const matched = tenants.find((t) => t.slug === slug || t.id === slug);
    if (matched) {
      return {
        tenant: matched,
        isRegistered: true,
        isUnknownSlug: false,
        matchKind: 'exact_slug',
      };
    }
    return {
      tenant: defaultTenant,
      isRegistered: false,
      isUnknownSlug: true,
      matchKind: 'unknown_slug',
    };
  }

  const rawHost = String(params.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
  if (
    rawHost &&
    rawHost !== 'localhost' &&
    !rawHost.startsWith('127.0.0.1') &&
    rawHost !== '[::1]' &&
    rawHost !== '::1'
  ) {
    const noWww = rawHost.startsWith('www.') ? rawHost.slice(4) : rawHost;
    const withWww = rawHost.startsWith('www.') ? rawHost : `www.${rawHost}`;
    const byDomain = tenants.find((t) => {
      if (t.primaryDomain && (t.primaryDomain === rawHost || t.primaryDomain === noWww)) {
        return true;
      }
      return t.domains.some((d) => d === rawHost || d === noWww || d === withWww);
    });
    if (byDomain) {
      return {
        tenant: byDomain,
        isRegistered: true,
        isUnknownSlug: false,
        matchKind: 'exact_domain',
      };
    }

    if (!rawHost.endsWith('.run.app') && !rawHost.endsWith('.pages.dev')) {
      const parts = noWww.split('.').filter(Boolean);
      if (parts.length >= 3) {
        const subSlug = sanitizeTenantId(parts[0]);
        if (
          subSlug &&
          subSlug !== 'www' &&
          subSlug !== 'app' &&
          subSlug !== 'api' &&
          subSlug !== 'aura'
        ) {
          const bySub = tenants.find((t) => t.slug === subSlug && t.id !== 'default');
          if (bySub) {
            return {
              tenant: bySub,
              isRegistered: true,
              isUnknownSlug: false,
              matchKind: 'subdomain',
            };
          }
        }
      }
    }
  }

  if (isTrustedPlatformHostEdge(rawHost, params.env)) {
    return {
      tenant: defaultTenant,
      isRegistered: true,
      isUnknownSlug: false,
      matchKind: 'platform_default',
    };
  }

  return {
    tenant: defaultTenant,
    isRegistered: false,
    isUnknownSlug: false,
    matchKind: 'unregistered',
  };
}

async function resolveTenantByEdgeRequest(params: {
  env: PagesEnv;
  host?: string;
  slugOverride?: string;
  tenantIdOverride?: string;
}): Promise<TenantServerRecord> {
  const result = await resolveTenantMatchByEdgeRequest(params);
  return result.tenant;
}

async function resolveDomainTenantMatchEdge(
  request: Request,
  env: PagesEnv,
  url: URL
): Promise<EdgeTenantMatchResult> {
  const host = String(
    request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host || ''
  );
  const slugOverride =
    String(url.searchParams.get('tenant') || '').trim() ||
    String(request.headers.get('x-tenant-slug') || '').trim();
  return resolveTenantMatchByEdgeRequest({
    env,
    host,
    slugOverride: slugOverride || undefined,
  });
}

async function resolveDomainTenantEdge(
  request: Request,
  env: PagesEnv,
  url: URL
): Promise<TenantServerRecord> {
  const match = await resolveDomainTenantMatchEdge(request, env, url);
  return match.tenant;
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
  domainMatch: EdgeTenantMatchResult;
  tenantExists: boolean;
  conflictingTenantHeader: boolean;
}> {
  const domainMatch = await resolveDomainTenantMatchEdge(request, env, url);
  const domainTenant = domainMatch.tenant;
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
          domainMatch,
          tenantExists: true,
          conflictingTenantHeader: false,
        };
      }
    }
    return {
      domainTenant,
      effectiveTenant: domainTenant,
      effectiveTenantId: domainTenant.id,
      userMatchesDomain: true,
      domainMatch,
      tenantExists: true,
      conflictingTenantHeader: false,
    };
  }

  if (authUser) {
    const userTid = sanitizeTenantId(authUser.tenant_id);
    const matchedTenant = tenants.find((t) => t.id === userTid);
    const tenantExists = Boolean(matchedTenant) || userTid === 'default';
    const userTenant =
      matchedTenant ||
      ({
        ...DEFAULT_TENANT_RECORD,
        id: userTid,
        slug: userTid,
      } as TenantServerRecord);

    const conflictingTenantHeader = Boolean(
      requestedTenantIdHeader && sanitizeTenantId(requestedTenantIdHeader) !== userTid
    );

    const matchesDomain =
      tenantExists &&
      domainMatch.isRegistered &&
      !domainMatch.isUnknownSlug &&
      !conflictingTenantHeader &&
      (domainTenant.id === userTid ||
        (!explicitSlug && domainMatch.matchKind === 'platform_default' && userTid === 'default'));

    return {
      domainTenant,
      effectiveTenant: matchesDomain ? userTenant : domainTenant,
      effectiveTenantId: matchesDomain ? userTid : domainTenant.id,
      userMatchesDomain: matchesDomain,
      domainMatch,
      tenantExists,
      conflictingTenantHeader,
    };
  }

  return {
    domainTenant,
    effectiveTenant: domainTenant,
    effectiveTenantId: domainTenant.id,
    userMatchesDomain: false,
    domainMatch,
    tenantExists: domainMatch.isRegistered,
    conflictingTenantHeader: false,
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
  const parsedDuration = Number(pkg.durationHours);
  const parsedDp = Number(pkg.downPaymentMin);
  return {
    id: pkg.id,
    tenant_id: sanitizeTenantId(tenantId),
    name: pkg.name,
    category: pkg.category,
    service_division: pkg.serviceDivision || 'makeup',
    price: Math.max(0, Math.round(Number(pkg.price) || 0)),
    duration_hours: Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 0,
    down_payment_min: Number.isFinite(parsedDp) && parsedDp > 0 ? Math.round(parsedDp) : 0,
    description: pkg.description || '',
    inclusions: Array.isArray(pkg.inclusions) ? pkg.inclusions : [],
    is_popular: Boolean(pkg.isPopular),
    image: pkg.image || null,
    tagline: pkg.tagline || null,
  };
}

function mapRowToPackage(row: Record<string, unknown>) {
  const parsedDuration = Number(row.duration_hours);
  const parsedDp = Number(row.down_payment_min);
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    serviceDivision: (row.service_division as 'makeup' | 'decor' | undefined) || 'makeup',
    price: Math.max(0, Number(row.price) || 0),
    durationHours: Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 0,
    downPaymentMin: Number.isFinite(parsedDp) && parsedDp > 0 ? Math.round(parsedDp) : 0,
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
  'paymentReceiptDate',
  'termsAccepted',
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
  'cancelledAt',
  'cancelledBy',
  'cancellationReason',
  'refundPolicy',
  'refundPercent',
  'refundAmount',
  'refundAccountId',
  'refundAccountName',
  'refundMethod',
  'refundDate',
  'refundReceiptUrl',
  'refundReceiptCode',
  'refundExpenseId',
  'refundExpenseCode',
  'refundBankRef',
  'cancellationRequest',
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
  const isCheckoutType = acc.type === 'bank' || acc.type === 'qris';
  return {
    id: acc.id,
    tenant_id: sanitizeTenantId(tenantId),
    name: acc.name,
    type: acc.type,
    account_number: acc.accountNumber || null,
    account_holder: acc.accountHolder || null,
    opening_balance: Number(acc.openingBalance || 0),
    is_active: acc.isActive !== false,
    show_in_checkout: isCheckoutType ? acc.showInCheckout !== false : false,
    qris_image_url:
      acc.type === 'qris' && typeof acc.qrisImageUrl === 'string' && acc.qrisImageUrl.trim()
        ? acc.qrisImageUrl.trim()
        : null,
  };
}

function mapRowToCashAccount(row: Record<string, unknown>) {
  const isCheckoutType = row.type === 'bank' || row.type === 'qris';
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    accountNumber: row.account_number || undefined,
    accountHolder: row.account_holder || undefined,
    openingBalance: Number(row.opening_balance || 0),
    isActive: row.is_active !== false,
    showInCheckout: isCheckoutType ? row.show_in_checkout !== false : false,
    qrisImageUrl:
      typeof row.qris_image_url === 'string' && row.qris_image_url.trim()
        ? row.qris_image_url.trim()
        : undefined,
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

function normalizeFonnteToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let token = raw.trim();
  if (
    (token.startsWith('"') && token.endsWith('"')) ||
    (token.startsWith("'") && token.endsWith("'"))
  ) {
    token = token.slice(1, -1).trim();
  }
  token = token.replace(/^bearer\s+/i, '').replace(/\s+/g, '');
  return token.slice(0, 256);
}

async function parseFonnteEdgeResponse(res: Response): Promise<Record<string, unknown>> {
  const rawText = await res.text().catch(() => '');
  if (!rawText) return {};
  try {
    const parsed = JSON.parse(rawText);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return { reason: `Respons server Fonnte tidak valid (HTTP ${res.status}).` };
  }
}

async function resolveEffectiveFonnteToken(
  env: PagesEnv,
  tenantId = 'default'
): Promise<{ token: string; source: 'tenant' | 'provider' | 'none' }> {
  const saved = await readRawIntegrationState(env, tenantId);
  const tenantToken = normalizeFonnteToken(saved.fonnteToken);
  if (tenantToken) {
    return { token: tenantToken, source: 'tenant' };
  }
  const providerToken = normalizeFonnteToken(env.FONNTE_API_TOKEN);
  if (providerToken) {
    return { token: providerToken, source: 'provider' };
  }
  return { token: '', source: 'none' };
}

async function getEnvDiagnostics(env: PagesEnv, tenantId = 'default') {
  const { token, source } = await resolveEffectiveFonnteToken(env, tenantId);
  const providerToken = normalizeFonnteToken(env.FONNTE_API_TOKEN);
  return {
    hasFonnteToken: Boolean(token),
    hasProviderFonnteToken: Boolean(providerToken),
    providerFonnteTokenMasked: maskSecretToken(providerToken),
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
    documentTemplatesOverride: sanitizeEdgeTenantDocumentTemplatesOverride(
      saved.documentTemplatesOverride
    ),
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
  minDuration: number;
  monthlyPrice?: number;
  yearlyPrice?: number;
  yearlyMinDuration?: number;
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
  durationCount?: number;
  subscriptionStatus?: 'active' | 'trial' | 'trial_expired';
  trialEndsAt?: string;
  paidAmount?: number;
  remainingAmount?: number;
  totalAmount?: number;
  activeOrderId?: string;
  subscribedAt: string;
  expiresAt: string;
}

const DEFAULT_EDGE_PLATFORM_SERVICES: EdgePlatformServicePlan[] = [
  {
    id: 'plan-starter-monthly',
    code: 'starter',
    name: 'Paket Starter',
    category: 'subscription',
    division: 'platform',
    billingCycle: 'monthly',
    defaultPrice: 150000,
    minDuration: 6,
    monthlyPrice: 150000,
    yearlyPrice: 1490000,
    yearlyMinDuration: 1,
    description:
      'Paket untuk bisnis rias & dekorasi pemula dengan subdomain bawaan. Lebih hemat jika berlangganan tahunan sekaligus.',
    features: [
      'Subdomain bisnis khusus (bisnis.domain)',
      'Manajemen Sales Order, Booking & Invoice PDF',
      'Kalender Jadwal & Katalog Layanan',
      'Notifikasi WhatsApp Otomatis Default Platform',
    ],
    isPopular: false,
    isActive: true,
  },
  {
    id: 'plan-pro-monthly',
    code: 'pro',
    name: 'Paket Pro',
    category: 'subscription',
    division: 'platform',
    billingCycle: 'monthly',
    defaultPrice: 350000,
    minDuration: 6,
    monthlyPrice: 350000,
    yearlyPrice: 3500000,
    yearlyMinDuration: 1,
    description:
      'Paket favorit dengan domain kustom bisnis, WhatsApp otomatis sendiri, dan penyimpanan media cloud. Hemat 2 bulan dengan paket tahunan.',
    features: [
      'Domain Kustom Bisnis Sendiri',
      'Notifikasi WhatsApp Bisnis Sendiri + Default Platform',
      'Penyimpanan Portofolio & Bukti Transfer Cloud',
      'Multi-Admin & Kontrol Role Tim',
      'Laporan Keuangan, Kas/Bank & Pengeluaran',
    ],
    isPopular: true,
    isActive: true,
  },
  {
    id: 'plan-enterprise-yearly',
    code: 'enterprise',
    name: 'Paket Enterprise',
    category: 'subscription',
    division: 'platform',
    billingCycle: 'monthly',
    defaultPrice: 750000,
    minDuration: 6,
    monthlyPrice: 750000,
    yearlyPrice: 7500000,
    yearlyMinDuration: 1,
    description:
      'Solusi lengkap skala enterprise & multi-tim untuk manajemen atelier wedding bervolume tinggi.',
    features: [
      'Unlimited Sales Order, Katalog Paket & Galeri Portofolio',
      'Kapasitas Penuh Penyimpanan Media & Domain Kustom',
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
    const rawMin = Number(obj.minDuration);
    const minDuration =
      Number.isFinite(rawMin) && rawMin >= 1
        ? Math.min(60, Math.round(rawMin))
        : billingCycle === 'monthly'
        ? 6
        : 1;
    const rawMonthly = Number(obj.monthlyPrice);
    const monthlyPrice =
      Number.isFinite(rawMonthly) && rawMonthly > 0 ? Math.round(rawMonthly) : undefined;
    const rawYearly = Number(obj.yearlyPrice);
    const yearlyPrice =
      Number.isFinite(rawYearly) && rawYearly > 0 ? Math.round(rawYearly) : undefined;
    const rawYearlyMin = Number(obj.yearlyMinDuration);
    const yearlyMinDuration =
      Number.isFinite(rawYearlyMin) && rawYearlyMin >= 1
        ? Math.min(60, Math.round(rawYearlyMin))
        : yearlyPrice
        ? 1
        : undefined;
    const baseDefault = Math.max(0, Math.round(Number(obj.defaultPrice) || 0));
    const defaultPrice =
      baseDefault > 0
        ? baseDefault
        : billingCycle === 'yearly'
        ? yearlyPrice || 0
        : monthlyPrice || 0;

    normalized.push({
      id: rawId || `plan-${Date.now()}-${i}`,
      code: rawCode || 'pro',
      name,
      category: String(obj.category || 'subscription').trim().slice(0, 40) || 'subscription',
      division: String(obj.division || 'platform').trim().slice(0, 40) || 'platform',
      billingCycle,
      defaultPrice,
      minDuration,
      ...(monthlyPrice ? { monthlyPrice } : {}),
      ...(yearlyPrice ? { yearlyPrice } : {}),
      ...(yearlyMinDuration ? { yearlyMinDuration } : {}),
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

function clampEdgeInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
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
        const trialEndsAt = obj.trialEndsAt ? String(obj.trialEndsAt) : undefined;
        let subscriptionStatus: EdgeTenantSubscriptionMeta['subscriptionStatus'] =
          obj.subscriptionStatus === 'trial'
            ? 'trial'
            : obj.subscriptionStatus === 'trial_expired'
            ? 'trial_expired'
            : 'active';
        if (subscriptionStatus === 'trial' && trialEndsAt) {
          const tEnd = Date.parse(trialEndsAt);
          if (Number.isFinite(tEnd) && Date.now() > tEnd) {
            subscriptionStatus = 'trial_expired';
          }
        }
        out[sanitizeTenantId(key)] = {
          serviceId: String(obj.serviceId || ''),
          serviceName: String(obj.serviceName || ''),
          plan: String(obj.plan || 'pro'),
          billingCycle: obj.billingCycle === 'yearly' ? 'yearly' : 'monthly',
          price: Math.max(0, Math.round(Number(obj.price) || 0)),
          durationCount: Number(obj.durationCount) > 0 ? Math.round(Number(obj.durationCount)) : undefined,
          subscriptionStatus,
          trialEndsAt,
          paidAmount: Number(obj.paidAmount) >= 0 ? Math.round(Number(obj.paidAmount)) : undefined,
          remainingAmount: Number(obj.remainingAmount) >= 0 ? Math.round(Number(obj.remainingAmount)) : undefined,
          totalAmount: Number(obj.totalAmount) >= 0 ? Math.round(Number(obj.totalAmount)) : undefined,
          activeOrderId: obj.activeOrderId ? String(obj.activeOrderId) : undefined,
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
  dpPercentage: number;
  trialDays: number;
  providerName?: string;
  providerTagline?: string;
  providerSignatureDataUrl?: string;
}

type EdgeContractVerificationStatus = 'pending_verification' | 'verified' | 'rejected';

interface EdgeSubscriptionContractSignature {
  contractNumber?: string;
  orderId?: string;
  ownerName: string;
  businessName: string;
  businessField: string;
  whatsappNumber?: string;
  agreementDate?: string;
  clientSignatureDataUrl?: string;
  clientSignedAt?: string;
  clientSignedByName?: string;
  providerSignatureDataUrl?: string;
  providerSignedAt?: string;
  providerSignedByName?: string;
  signatureHash?: string;
  verificationStatus?: EdgeContractVerificationStatus;
  verifiedAt?: string;
  verifiedBy?: string;
  verificationNotes?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}

interface EdgeSuperAdminContractListItem {
  key: string;
  sourceType: 'order' | 'tenant';
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  primaryDomain?: string;
  ownerEmail?: string;
  orderId?: string;
  invoiceCode?: string;
  serviceName?: string;
  billingCycle?: 'monthly' | 'yearly';
  durationCount?: number;
  amount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  orderStatus?: EdgeTenantSubscriptionOrder['status'];
  createdAt?: string;
  contractNumber: string;
  verificationStatus: 'unsigned' | EdgeContractVerificationStatus;
  contractData: EdgeSubscriptionContractSignature;
}

interface EdgeSubscriptionPaymentRecord {
  id: string;
  stage: 'dp' | 'pelunasan' | 'full';
  amount: number;
  paymentMethod: 'transfer_bank' | 'qris' | 'virtual_account';
  paymentBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentNotes?: string;
  status: 'waiting_confirmation' | 'confirmed' | 'rejected';
  submittedAt: string;
  confirmedAt?: string;
  confirmedBy?: string;
  rejectionReason?: string;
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
  unitPrice: number;
  durationCount: number;
  minDuration: number;
  amount: number;
  paymentPlan: 'dp' | 'full';
  dpPercentage: number;
  dpAmount: number;
  paidAmount: number;
  remainingAmount: number;
  trialDays: number;
  trialStartedAt?: string;
  trialEndsAt?: string;
  dpConfirmedAt?: string;
  paymentMethod: 'transfer_bank' | 'qris' | 'virtual_account';
  paymentBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentNotes?: string;
  submittedByEmail?: string;
  submittedByName?: string;
  status: 'pending_payment' | 'waiting_confirmation' | 'trial_active' | 'confirmed' | 'rejected';
  createdAt: string;
  paidSubmittedAt?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  rejectionReason?: string;
  activatedExpiresAt?: string;
  paymentHistory: EdgeSubscriptionPaymentRecord[];
  contractData?: EdgeSubscriptionContractSignature;
}

const DEFAULT_EDGE_PLATFORM_BILLING: EdgePlatformBillingConfig = {
  bankName: 'Bank BCA',
  accountNumber: '8800123456',
  accountHolder: 'PT Aura Atelier Platform',
  qrisNote:
    'Scan QRIS resmi Aura Atelier Platform atau transfer ke rekening tujuan dan cantumkan Kode Invoice pada berita transfer.',
  whatsappContact: '6281234567890',
  dpPercentage: 30,
  trialDays: 3,
  providerName: 'MEDIA CREATIVE DIGITAL',
  providerTagline: 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT',
};

function sanitizeEdgeSignatureUrl(raw: unknown): string | undefined {
  const safe = sanitizeEdgeDisplayUrl(raw);
  if (!safe) return undefined;
  if (safe.length > 350000) return undefined;
  return safe;
}

function sanitizeEdgeContractRecord(raw: unknown): EdgeSubscriptionContractSignature | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const ownerName = String(obj.ownerName || '').trim().slice(0, 120);
  const businessName = String(obj.businessName || '').trim().slice(0, 120);
  if (!ownerName && !businessName && !obj.clientSignatureDataUrl && !obj.providerSignatureDataUrl) {
    return undefined;
  }
  const clientSignatureDataUrl = sanitizeEdgeSignatureUrl(obj.clientSignatureDataUrl);
  const rawVerStatus = String(obj.verificationStatus || '');
  const verificationStatus: EdgeContractVerificationStatus | undefined =
    rawVerStatus === 'verified'
      ? 'verified'
      : rawVerStatus === 'rejected'
      ? 'rejected'
      : rawVerStatus === 'pending_verification'
      ? 'pending_verification'
      : clientSignatureDataUrl
      ? 'pending_verification'
      : undefined;

  return {
    contractNumber: obj.contractNumber ? String(obj.contractNumber).trim().slice(0, 80) : undefined,
    orderId: obj.orderId ? String(obj.orderId).trim().slice(0, 80) : undefined,
    ownerName,
    businessName,
    businessField: String(obj.businessField || 'Wedding Decoration & Make Up Artist')
      .trim()
      .slice(0, 160),
    whatsappNumber: obj.whatsappNumber ? String(obj.whatsappNumber).trim().slice(0, 32) : undefined,
    agreementDate: obj.agreementDate ? String(obj.agreementDate).trim().slice(0, 40) : undefined,
    clientSignatureDataUrl,
    clientSignedAt: obj.clientSignedAt ? String(obj.clientSignedAt) : undefined,
    clientSignedByName: obj.clientSignedByName
      ? String(obj.clientSignedByName).trim().slice(0, 120)
      : undefined,
    providerSignatureDataUrl: sanitizeEdgeSignatureUrl(obj.providerSignatureDataUrl),
    providerSignedAt: obj.providerSignedAt ? String(obj.providerSignedAt) : undefined,
    providerSignedByName: obj.providerSignedByName
      ? String(obj.providerSignedByName).trim().slice(0, 120)
      : undefined,
    signatureHash: obj.signatureHash ? String(obj.signatureHash).trim().slice(0, 40) : undefined,
    verificationStatus,
    verifiedAt: obj.verifiedAt ? String(obj.verifiedAt) : undefined,
    verifiedBy: obj.verifiedBy ? String(obj.verifiedBy).trim().slice(0, 120) : undefined,
    verificationNotes: obj.verificationNotes
      ? String(obj.verificationNotes).trim().slice(0, 500)
      : undefined,
    rejectedAt: obj.rejectedAt ? String(obj.rejectedAt) : undefined,
    rejectionReason: obj.rejectionReason
      ? String(obj.rejectionReason).trim().slice(0, 500)
      : undefined,
  };
}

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
      dpPercentage: clampEdgeInt(obj.dpPercentage, DEFAULT_EDGE_PLATFORM_BILLING.dpPercentage, 1, 100),
      trialDays: clampEdgeInt(obj.trialDays, DEFAULT_EDGE_PLATFORM_BILLING.trialDays, 1, 30),
      providerName: obj.providerName
        ? String(obj.providerName).trim().slice(0, 120)
        : DEFAULT_EDGE_PLATFORM_BILLING.providerName,
      providerTagline: obj.providerTagline
        ? String(obj.providerTagline).trim().slice(0, 160)
        : DEFAULT_EDGE_PLATFORM_BILLING.providerTagline,
      providerSignatureDataUrl: sanitizeEdgeSignatureUrl(obj.providerSignatureDataUrl),
    };
  }
  return { ...DEFAULT_EDGE_PLATFORM_BILLING };
}

async function readAllEdgeTenantContracts(
  env: PagesEnv
): Promise<Record<string, EdgeSubscriptionContractSignature>> {
  const result: Record<string, EdgeSubscriptionContractSignature> = {};
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (saved.tenantContracts && typeof saved.tenantContracts === 'object') {
    const mapObj = saved.tenantContracts as Record<string, unknown>;
    for (const [k, v] of Object.entries(mapObj)) {
      const parsed = sanitizeEdgeContractRecord(v);
      if (parsed) {
        result[sanitizeTenantId(k)] = parsed;
      }
    }
  }
  return result;
}

async function readEdgeTenantSubscriptionContract(
  env: PagesEnv,
  tenantId: string
): Promise<EdgeSubscriptionContractSignature | null> {
  const tid = sanitizeTenantId(tenantId);
  const allContracts = await readAllEdgeTenantContracts(env);
  return allContracts[tid] || null;
}

async function persistEdgeTenantContractEntry(
  env: PagesEnv,
  tenantId: string,
  contract: EdgeSubscriptionContractSignature
): Promise<void> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('Database Supabase belum terhubung di server.');
  }
  const tid = sanitizeTenantId(tenantId);
  const nowIso = new Date().toISOString();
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
  const currentContracts =
    existingIntegrationCfg.tenantContracts &&
    typeof existingIntegrationCfg.tenantContracts === 'object'
      ? (existingIntegrationCfg.tenantContracts as Record<string, unknown>)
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
        tenantContracts: {
          ...currentContracts,
          [tid]: contract,
        },
      },
      updated_at: nowIso,
    },
  ]);
}

async function listEdgeContractsForSuperAdmin(env: PagesEnv): Promise<{
  contracts: EdgeSuperAdminContractListItem[];
  platformBilling: EdgePlatformBillingConfig;
}> {
  const [tenants, orders, tenantContractsMap, platformBilling] = await Promise.all([
    listTenantsFromEdgeDb(env),
    readEdgeSubscriptionOrders(env),
    readAllEdgeTenantContracts(env),
    readEdgePlatformBillingConfig(env),
  ]);
  const tenantMap = new Map(tenants.map((t) => [t.id, t]));
  const items: EdgeSuperAdminContractListItem[] = [];
  const representedOrderIds = new Set<string>();
  const representedSignatures = new Set<string>();

  for (const o of orders) {
    representedOrderIds.add(o.id);
    const t = tenantMap.get(o.tenantId);
    const c = o.contractData;
    if (c?.signatureHash) representedSignatures.add(`${o.tenantId}:${c.signatureHash}`);
    if (c?.contractNumber) representedSignatures.add(`${o.tenantId}:${c.contractNumber}`);

    const contractData: EdgeSubscriptionContractSignature = c || {
      contractNumber: `MCD/PNW/${o.invoiceCode}`,
      orderId: o.id,
      ownerName: o.submittedByName || t?.name || o.tenantName,
      businessName: t?.name || o.tenantName,
      businessField: 'Wedding Decoration & Make Up Artist',
      agreementDate: o.createdAt.split('T')[0],
    };
    const verificationStatus: EdgeSuperAdminContractListItem['verificationStatus'] =
      contractData.clientSignatureDataUrl
        ? contractData.verificationStatus || 'pending_verification'
        : 'unsigned';

    items.push({
      key: `order:${o.id}`,
      sourceType: 'order',
      tenantId: o.tenantId,
      tenantSlug: t?.slug || o.tenantSlug || o.tenantId,
      tenantName: t?.name || o.tenantName,
      primaryDomain: t?.primaryDomain,
      ownerEmail: t?.ownerEmail,
      orderId: o.id,
      invoiceCode: o.invoiceCode,
      serviceName: o.serviceName,
      billingCycle: o.billingCycle,
      durationCount: o.durationCount,
      amount: o.amount,
      paidAmount: o.paidAmount,
      remainingAmount: o.remainingAmount,
      orderStatus: o.status,
      createdAt: contractData.clientSignedAt || o.createdAt,
      contractNumber: contractData.contractNumber || `MCD/PNW/${o.invoiceCode}`,
      verificationStatus,
      contractData,
    });
  }

  for (const [tid, standalone] of Object.entries(tenantContractsMap)) {
    const isRepresented =
      (standalone.orderId && representedOrderIds.has(standalone.orderId)) ||
      (standalone.signatureHash && representedSignatures.has(`${tid}:${standalone.signatureHash}`)) ||
      (standalone.contractNumber && representedSignatures.has(`${tid}:${standalone.contractNumber}`));
    if (isRepresented) continue;

    const t = tenantMap.get(tid);
    const verificationStatus: EdgeSuperAdminContractListItem['verificationStatus'] =
      standalone.clientSignatureDataUrl
        ? standalone.verificationStatus || 'pending_verification'
        : 'unsigned';

    items.push({
      key: `tenant:${tid}`,
      sourceType: 'tenant',
      tenantId: tid,
      tenantSlug: t?.slug || tid,
      tenantName: t?.name || standalone.businessName || tid,
      primaryDomain: t?.primaryDomain,
      ownerEmail: t?.ownerEmail,
      createdAt: standalone.clientSignedAt || t?.createdAt || new Date().toISOString(),
      contractNumber: standalone.contractNumber || `MCD/PNW/${tid.toUpperCase()}/2026`,
      verificationStatus,
      contractData: standalone,
    });
  }

  const priorityRank: Record<EdgeSuperAdminContractListItem['verificationStatus'], number> = {
    pending_verification: 0,
    rejected: 1,
    unsigned: 2,
    verified: 3,
  };

  items.sort((a, b) => {
    const rankDiff = priorityRank[a.verificationStatus] - priorityRank[b.verificationStatus];
    if (rankDiff !== 0) return rankDiff;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });

  return { contracts: items, platformBilling };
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
    dpPercentage:
      input.dpPercentage !== undefined
        ? clampEdgeInt(input.dpPercentage, current.dpPercentage, 1, 100)
        : current.dpPercentage,
    trialDays:
      input.trialDays !== undefined
        ? clampEdgeInt(input.trialDays, current.trialDays, 1, 30)
        : current.trialDays,
    providerName:
      input.providerName !== undefined
        ? String(input.providerName).trim().slice(0, 120) || DEFAULT_EDGE_PLATFORM_BILLING.providerName
        : current.providerName || DEFAULT_EDGE_PLATFORM_BILLING.providerName,
    providerTagline:
      input.providerTagline !== undefined
        ? String(input.providerTagline).trim().slice(0, 160) || DEFAULT_EDGE_PLATFORM_BILLING.providerTagline
        : current.providerTagline || DEFAULT_EDGE_PLATFORM_BILLING.providerTagline,
    providerSignatureDataUrl:
      input.providerSignatureDataUrl !== undefined
        ? String(input.providerSignatureDataUrl).trim()
          ? sanitizeEdgeSignatureUrl(input.providerSignatureDataUrl)
          : undefined
        : current.providerSignatureDataUrl,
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

const DEFAULT_EDGE_INVOICE_TPL: EdgeDocumentStyleTemplate = {
  preset: 'classic',
  paperSize: 'a4',
  accentColor: '#1C1917',
  fontFamily: 'sans',
  headerLayout: 'split',
  showLogo: true,
  customLogoUrl: '',
  headerSubtitle: 'Atelier Dekorasi & Tata Rias Pengantin',
  headerNote: '',
  showStamp: false,
  stampUrl: '',
  stampLabel: 'DOKUMEN RESMI',
  showSignature: true,
  signatureUrl: '',
  signerName: '',
  signerTitle: 'Penanggung Jawab / Pimpinan',
  footerNote: 'Terima kasih telah mempercayakan momen berharga Anda bersama kami.',
  showBankDetails: true,
  showTerms: true,
  showLineItemNotes: true,
};

const DEFAULT_EDGE_REPORT_TPL: EdgeDocumentStyleTemplate = {
  preset: 'modern',
  paperSize: 'a4',
  accentColor: '#1677FF',
  fontFamily: 'sans',
  headerLayout: 'split',
  showLogo: true,
  customLogoUrl: '',
  headerSubtitle: 'Laporan Keuangan & Arus Kas',
  headerNote: 'Dokumen ringkasan arus kas, piutang, dan performa layanan.',
  showStamp: false,
  stampUrl: '',
  stampLabel: 'VERIFIKASI KEUANGAN',
  showSignature: true,
  signatureUrl: '',
  signerName: '',
  signerTitle: 'Penanggung Jawab Keuangan',
  footerNote: 'Dicetak otomatis dari sistem administrasi bisnis.',
  showBankDetails: false,
  showTerms: false,
  showLineItemNotes: true,
};

function sanitizeEdgeDocUrl(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (s.startsWith('/api/media/')) return s.slice(0, 500);
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
    return s.slice(0, 350000);
  }
  return sanitizeEdgeDisplayUrl(s) || '';
}

function sanitizeEdgeDocStyle(
  raw: unknown,
  fallback: EdgeDocumentStyleTemplate
): EdgeDocumentStyleTemplate {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const preset =
    o.preset === 'classic' || o.preset === 'modern' || o.preset === 'editorial' || o.preset === 'compact'
      ? o.preset
      : fallback.preset;
  const paperSize =
    o.paperSize === 'a4' || o.paperSize === 'a5' || o.paperSize === 'thermal80'
      ? o.paperSize
      : fallback.paperSize;
  const fontFamily =
    o.fontFamily === 'sans' || o.fontFamily === 'serif' || o.fontFamily === 'dm' || o.fontFamily === 'mono'
      ? o.fontFamily
      : fallback.fontFamily;
  const headerLayout =
    o.headerLayout === 'split' || o.headerLayout === 'centered' || o.headerLayout === 'minimal'
      ? o.headerLayout
      : fallback.headerLayout;
  const rawHex = typeof o.accentColor === 'string' ? o.accentColor.trim() : '';
  const accentColor = /^#[0-9a-fA-F]{3,6}$/.test(rawHex) ? rawHex.toUpperCase() : fallback.accentColor;

  return {
    preset,
    paperSize,
    accentColor,
    fontFamily,
    headerLayout,
    showLogo: o.showLogo !== undefined ? Boolean(o.showLogo) : fallback.showLogo,
    customLogoUrl:
      o.customLogoUrl !== undefined ? sanitizeEdgeDocUrl(o.customLogoUrl) : fallback.customLogoUrl || '',
    headerSubtitle:
      o.headerSubtitle !== undefined
        ? String(o.headerSubtitle || '').trim().slice(0, 140)
        : fallback.headerSubtitle || '',
    headerNote:
      o.headerNote !== undefined
        ? String(o.headerNote || '').trim().slice(0, 240)
        : fallback.headerNote || '',
    showStamp: o.showStamp !== undefined ? Boolean(o.showStamp) : fallback.showStamp,
    stampUrl: o.stampUrl !== undefined ? sanitizeEdgeDocUrl(o.stampUrl) : fallback.stampUrl || '',
    stampLabel:
      o.stampLabel !== undefined
        ? String(o.stampLabel || '').trim().slice(0, 48)
        : fallback.stampLabel || '',
    showSignature: o.showSignature !== undefined ? Boolean(o.showSignature) : fallback.showSignature,
    signatureUrl:
      o.signatureUrl !== undefined ? sanitizeEdgeDocUrl(o.signatureUrl) : fallback.signatureUrl || '',
    signerName:
      o.signerName !== undefined
        ? String(o.signerName || '').trim().slice(0, 100)
        : fallback.signerName || '',
    signerTitle:
      o.signerTitle !== undefined
        ? String(o.signerTitle || '').trim().slice(0, 100)
        : fallback.signerTitle || '',
    footerNote:
      o.footerNote !== undefined
        ? String(o.footerNote || '').trim().slice(0, 280)
        : fallback.footerNote || '',
    showBankDetails: o.showBankDetails !== undefined ? Boolean(o.showBankDetails) : fallback.showBankDetails,
    showTerms: o.showTerms !== undefined ? Boolean(o.showTerms) : fallback.showTerms,
    showLineItemNotes:
      o.showLineItemNotes !== undefined ? Boolean(o.showLineItemNotes) : fallback.showLineItemNotes,
  };
}

function sanitizeEdgeGlobalDocumentTemplatesConfig(raw: unknown): EdgeGlobalDocumentTemplatesConfig {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    invoice: sanitizeEdgeDocStyle(o.invoice, DEFAULT_EDGE_INVOICE_TPL),
    financialReport: sanitizeEdgeDocStyle(o.financialReport, DEFAULT_EDGE_REPORT_TPL),
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : undefined,
    updatedBy: typeof o.updatedBy === 'string' ? o.updatedBy.slice(0, 100) : undefined,
  };
}

function sanitizeEdgeTenantDocumentTemplatesOverride(
  raw: unknown
): EdgeTenantDocumentTemplatesOverride {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    useCustomInvoice: Boolean(o.useCustomInvoice),
    invoice:
      o.invoice && typeof o.invoice === 'object'
        ? sanitizeEdgeDocStyle(o.invoice, DEFAULT_EDGE_INVOICE_TPL)
        : undefined,
    useCustomFinancialReport: Boolean(o.useCustomFinancialReport),
    financialReport:
      o.financialReport && typeof o.financialReport === 'object'
        ? sanitizeEdgeDocStyle(o.financialReport, DEFAULT_EDGE_REPORT_TPL)
        : undefined,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : undefined,
  };
}

async function readEdgePlatformDocumentTemplatesConfig(
  env: PagesEnv
): Promise<EdgeGlobalDocumentTemplatesConfig> {
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (saved.globalDocumentTemplates && typeof saved.globalDocumentTemplates === 'object') {
    return sanitizeEdgeGlobalDocumentTemplatesConfig(saved.globalDocumentTemplates);
  }
  return sanitizeEdgeGlobalDocumentTemplatesConfig({});
}

async function writeEdgePlatformDocumentTemplatesConfig(
  env: PagesEnv,
  input: unknown,
  updatedBy?: string
): Promise<EdgeGlobalDocumentTemplatesConfig> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('Database Supabase belum terhubung di server.');
  }
  const sanitized = sanitizeEdgeGlobalDocumentTemplatesConfig(input);
  const next: EdgeGlobalDocumentTemplatesConfig = {
    ...sanitized,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy ? String(updatedBy).trim().slice(0, 100) : sanitized.updatedBy,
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
        globalDocumentTemplates: next,
      },
      updated_at: new Date().toISOString(),
    },
  ]);
  return next;
}

interface EdgePlatformSeoConfig {
  defaultOgImage: string;
  defaultTitleSuffix: string;
  updatedAt?: string;
  updatedBy?: string;
}

function sanitizeEdgePlatformSeoConfig(raw: unknown): EdgePlatformSeoConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawImage = typeof obj.defaultOgImage === 'string' ? obj.defaultOgImage.trim() : '';
  const safeImage =
    rawImage && !/^data:/i.test(rawImage) ? sanitizeEdgeDisplayUrl(rawImage) || '' : '';
  return {
    defaultOgImage: safeImage,
    defaultTitleSuffix:
      typeof obj.defaultTitleSuffix === 'string'
        ? obj.defaultTitleSuffix.trim().slice(0, 80)
        : '',
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
  };
}

async function readEdgePlatformSeoConfig(env: PagesEnv): Promise<EdgePlatformSeoConfig> {
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (saved.platformSeo && typeof saved.platformSeo === 'object') {
    return sanitizeEdgePlatformSeoConfig(saved.platformSeo);
  }
  return sanitizeEdgePlatformSeoConfig({});
}

async function writeEdgePlatformSeoConfig(
  env: PagesEnv,
  input: unknown,
  updatedBy?: string
): Promise<EdgePlatformSeoConfig> {
  const sb = getSupabaseServerCreds(env);
  if (!sb) {
    throw new Error('Database Supabase belum terhubung di server.');
  }
  const sanitized = sanitizeEdgePlatformSeoConfig(input);
  const next: EdgePlatformSeoConfig = {
    ...sanitized,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy ? String(updatedBy).trim().slice(0, 100) : sanitized.updatedBy,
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
        platformSeo: next,
      },
      updated_at: new Date().toISOString(),
    },
  ]);
  return next;
}

function sanitizeEdgePaymentHistory(raw: unknown): EdgeSubscriptionPaymentRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => ({
      id: String(p.id || `subpay-${crypto.randomUUID()}`),
      stage: (
        p.stage === 'dp' || p.stage === 'pelunasan' ? p.stage : 'full'
      ) as EdgeSubscriptionPaymentRecord['stage'],
      amount: Math.max(0, Math.round(Number(p.amount) || 0)),
      paymentMethod: (
        p.paymentMethod === 'qris'
          ? 'qris'
          : p.paymentMethod === 'virtual_account'
          ? 'virtual_account'
          : 'transfer_bank'
      ) as EdgeSubscriptionPaymentRecord['paymentMethod'],
      paymentBankName: p.paymentBankName ? String(p.paymentBankName) : undefined,
      paymentSenderName: p.paymentSenderName ? String(p.paymentSenderName) : undefined,
      paymentReceiptUrl: p.paymentReceiptUrl ? String(p.paymentReceiptUrl) : undefined,
      paymentNotes: p.paymentNotes ? String(p.paymentNotes) : undefined,
      status: (
        p.status === 'confirmed' || p.status === 'rejected' ? p.status : 'waiting_confirmation'
      ) as EdgeSubscriptionPaymentRecord['status'],
      submittedAt: String(p.submittedAt || new Date().toISOString()),
      confirmedAt: p.confirmedAt ? String(p.confirmedAt) : undefined,
      confirmedBy: p.confirmedBy ? String(p.confirmedBy) : undefined,
      rejectionReason: p.rejectionReason ? String(p.rejectionReason) : undefined,
    }));
}

async function readEdgeSubscriptionOrders(env: PagesEnv): Promise<EdgeTenantSubscriptionOrder[]> {
  const saved = (await readRawIntegrationState(env, 'default')) as unknown as Record<string, unknown>;
  if (!Array.isArray(saved.subscriptionOrders)) return [];
  return saved.subscriptionOrders
    .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
    .map((o) => {
      const billingCycle = (o.billingCycle === 'yearly' ? 'yearly' : 'monthly') as
        | 'monthly'
        | 'yearly';
      const amount = Math.max(0, Math.round(Number(o.amount) || 0));
      const durationCount = Math.max(1, Math.round(Number(o.durationCount) || 1));
      const minDuration = Math.max(1, Math.round(Number(o.minDuration) || 1));
      const unitPrice = Math.max(0, Math.round(Number(o.unitPrice) || Math.round(amount / durationCount)));
      const dpPercentage = clampEdgeInt(o.dpPercentage, 30, 1, 100);
      const dpAmount =
        Number(o.dpAmount) >= 0
          ? Math.round(Number(o.dpAmount))
          : Math.round((amount * dpPercentage) / 100);
      const status = (
        o.status === 'waiting_confirmation' ||
        o.status === 'trial_active' ||
        o.status === 'confirmed' ||
        o.status === 'rejected'
          ? o.status
          : 'pending_payment'
      ) as EdgeTenantSubscriptionOrder['status'];
      const paidAmount =
        Number(o.paidAmount) >= 0
          ? Math.round(Number(o.paidAmount))
          : status === 'confirmed'
          ? amount
          : 0;
      const remainingAmount =
        Number(o.remainingAmount) >= 0
          ? Math.round(Number(o.remainingAmount))
          : Math.max(0, amount - paidAmount);
      let history = sanitizeEdgePaymentHistory(o.paymentHistory);
      if (history.length === 0 && (o.paidSubmittedAt || o.paymentSenderName || o.paymentReceiptUrl)) {
        history = [
          {
            id: `subpay-legacy-${String(o.id || '1')}`,
            stage: o.paymentPlan === 'dp' && remainingAmount > 0 ? 'dp' : 'full',
            amount: paidAmount > 0 ? paidAmount : amount,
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
            status:
              status === 'confirmed'
                ? 'confirmed'
                : status === 'rejected'
                ? 'rejected'
                : 'waiting_confirmation',
            submittedAt: String(o.paidSubmittedAt || o.createdAt || new Date().toISOString()),
            confirmedAt: o.confirmedAt ? String(o.confirmedAt) : undefined,
            confirmedBy: o.confirmedBy ? String(o.confirmedBy) : undefined,
            rejectionReason: o.rejectionReason ? String(o.rejectionReason) : undefined,
          },
        ];
      }
      return {
        id: String(o.id || ''),
        invoiceCode: String(o.invoiceCode || ''),
        tenantId: sanitizeTenantId(o.tenantId),
        tenantName: String(o.tenantName || 'Mitra Bisnis'),
        tenantSlug: sanitizeTenantId(o.tenantSlug || o.tenantId),
        serviceId: String(o.serviceId || ''),
        serviceCode: String(o.serviceCode || 'pro'),
        serviceName: String(o.serviceName || 'Paket Langganan'),
        billingCycle,
        unitPrice,
        durationCount,
        minDuration,
        amount,
        paymentPlan: (o.paymentPlan === 'dp' ? 'dp' : 'full') as 'dp' | 'full',
        dpPercentage,
        dpAmount,
        paidAmount,
        remainingAmount,
        trialDays: clampEdgeInt(o.trialDays, 3, 1, 30),
        trialStartedAt: o.trialStartedAt ? String(o.trialStartedAt) : undefined,
        trialEndsAt: o.trialEndsAt ? String(o.trialEndsAt) : undefined,
        dpConfirmedAt: o.dpConfirmedAt ? String(o.dpConfirmedAt) : undefined,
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
        status,
        createdAt: String(o.createdAt || new Date().toISOString()),
        paidSubmittedAt: o.paidSubmittedAt ? String(o.paidSubmittedAt) : undefined,
        confirmedAt: o.confirmedAt ? String(o.confirmedAt) : undefined,
        confirmedBy: o.confirmedBy ? String(o.confirmedBy) : undefined,
        rejectionReason: o.rejectionReason ? String(o.rejectionReason) : undefined,
        activatedExpiresAt: o.activatedExpiresAt ? String(o.activatedExpiresAt) : undefined,
        paymentHistory: history,
        contractData: sanitizeEdgeContractRecord(o.contractData),
      };
    })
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
  serviceId: string,
  options?: {
    durationCount?: number;
    billingCycle?: 'monthly' | 'yearly';
    unitPrice?: number;
    serviceName?: string;
    mode?: 'active' | 'trial';
    trialDays?: number;
    paidAmount?: number;
    remainingAmount?: number;
    totalAmount?: number;
    activeOrderId?: string;
  }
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

  const effectiveCycle: 'monthly' | 'yearly' =
    options?.billingCycle === 'yearly' &&
    ((chosen.yearlyPrice && chosen.yearlyPrice > 0) || chosen.billingCycle === 'yearly')
      ? 'yearly'
      : options?.billingCycle === 'monthly' &&
        ((chosen.monthlyPrice && chosen.monthlyPrice > 0) || chosen.billingCycle === 'monthly')
      ? 'monthly'
      : chosen.billingCycle;

  const effectiveUnitPrice =
    typeof options?.unitPrice === 'number' && options.unitPrice >= 0
      ? Math.round(options.unitPrice)
      : effectiveCycle === 'yearly' && chosen.yearlyPrice && chosen.yearlyPrice > 0
      ? chosen.yearlyPrice
      : effectiveCycle === 'monthly' && chosen.monthlyPrice && chosen.monthlyPrice > 0
      ? chosen.monthlyPrice
      : chosen.defaultPrice;

  const defaultMinForCycle =
    effectiveCycle === 'yearly'
      ? chosen.yearlyMinDuration || (chosen.billingCycle === 'yearly' ? chosen.minDuration : 1)
      : chosen.billingCycle === 'monthly'
      ? chosen.minDuration
      : 6;

  const now = new Date();
  const expires = new Date(now);
  const mode = options?.mode === 'trial' ? 'trial' : 'active';
  const durationCount = Math.max(
    1,
    Math.round(Number(options?.durationCount) || defaultMinForCycle || 1)
  );
  if (mode === 'trial') {
    const trialDays = Math.max(1, Math.min(30, Math.round(Number(options?.trialDays) || 3)));
    expires.setDate(expires.getDate() + trialDays);
  } else if (effectiveCycle === 'yearly') {
    expires.setFullYear(expires.getFullYear() + durationCount);
  } else {
    expires.setMonth(expires.getMonth() + durationCount);
  }

  const totalAmount =
    options?.totalAmount !== undefined
      ? Math.max(0, Math.round(options.totalAmount))
      : effectiveUnitPrice * durationCount;
  const paidAmount =
    options?.paidAmount !== undefined
      ? Math.max(0, Math.round(options.paidAmount))
      : mode === 'active'
      ? totalAmount
      : 0;
  const remainingAmount =
    options?.remainingAmount !== undefined
      ? Math.max(0, Math.round(options.remainingAmount))
      : Math.max(0, totalAmount - paidAmount);

  const meta: EdgeTenantSubscriptionMeta = {
    serviceId: chosen.id,
    serviceName: options?.serviceName || chosen.name,
    plan: chosen.code || chosen.id,
    billingCycle: effectiveCycle,
    price: effectiveUnitPrice,
    durationCount,
    subscriptionStatus: mode,
    trialEndsAt: mode === 'trial' ? expires.toISOString() : undefined,
    paidAmount,
    remainingAmount,
    totalAmount,
    activeOrderId: options?.activeOrderId,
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
  patch: Partial<
    Omit<IntegrationRuntimeConfig, 'messageTemplates' | 'changelogs' | 'documentTemplatesOverride'>
  > & {
    messageTemplates?: Partial<MessageTemplatesMap>;
    documentTemplatesOverride?: EdgeTenantDocumentTemplatesOverride;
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

  let nextFonnteToken = normalizeFonnteToken(currentRaw.fonnteToken);
  if (patch.clearFonnteToken) {
    nextFonnteToken = '';
  } else if (patch.fonnteToken !== undefined) {
    nextFonnteToken = normalizeFonnteToken(patch.fonnteToken);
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
    documentTemplatesOverride:
      patch.documentTemplatesOverride !== undefined
        ? {
            ...sanitizeEdgeTenantDocumentTemplatesOverride(patch.documentTemplatesOverride),
            updatedAt: new Date().toISOString(),
          }
        : current.documentTemplatesOverride,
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
      Array.isArray(payload.addons) ||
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
    if (Array.isArray(payload.addons)) {
      const seenAddonIds = new Set<string>();
      nextCatalogMeta.addons = payload.addons
        .slice(0, 300)
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((a) => {
          const id = String(a.id || '').trim().slice(0, 80);
          const name = String(a.name || '').trim().slice(0, 120);
          const rawPrice = Number(a.price);
          const price =
            Number.isFinite(rawPrice) && rawPrice >= 0
              ? Math.min(Math.round(rawPrice), 1e12)
              : 0;
          const description =
            typeof a.description === 'string' ? a.description.trim().slice(0, 500) : '';
          const division =
            typeof a.division === 'string' && a.division.trim()
              ? a.division.trim().slice(0, 80)
              : 'all';
          const isActive = a.isActive !== false;
          return { id, name, price, description, division, isActive };
        })
        .filter((a) => {
          if (!a.id || !a.name || seenAddonIds.has(a.id)) return false;
          seenAddonIds.add(a.id);
          return true;
        });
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
    addons: Array.isArray(catalogMeta?.addons) ? catalogMeta.addons : [],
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
        'Layanan WhatsApp otomatis belum diatur. Masukkan Token WhatsApp bisnis atau hubungi pengelola platform.',
    };
  }
  const sourceLabel = source === 'tenant' ? 'Token Bisnis' : 'Token Default Platform';
  try {
    const res = await fetch('https://api.fonnte.com/device', {
      method: 'POST',
      headers: { Authorization: token },
    });
    const data = await parseFonnteEdgeResponse(res);
    if (data?.status) {
      const device = String(data.device || '').trim();
      const deviceStatus = String(data.device_status || '').trim().toLowerCase();
      const pkg = String(data.package || 'Aktif').trim();
      if (deviceStatus && deviceStatus !== 'connect') {
        return {
          status: false,
          source,
          device: device || undefined,
          message: `Token ${sourceLabel} valid untuk nomor ${device || '-'}, tetapi perangkat WhatsApp sedang berstatus "${deviceStatus}". Silakan scan ulang QR di dashboard Fonnte.`,
        };
      }
      return {
        status: true,
        source,
        message: `Terhubung (${sourceLabel}): ${device || 'WhatsApp Device Aktif'} (Paket: ${pkg})`,
        device: device || undefined,
      };
    }
    return {
      status: false,
      source,
      message:
        String(data?.reason || data?.message || '').trim() ||
        `Token Fonnte (${sourceLabel}) tidak valid atau perangkat WhatsApp belum scan QR (HTTP ${res.status}).`,
    };
  } catch {
    return { status: false, source, message: 'Gagal terhubung ke layanan WhatsApp otomatis.' };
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
        'Layanan WhatsApp otomatis belum aktif. Gunakan tombol WhatsApp Langsung.',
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
    const data = await parseFonnteEdgeResponse(res);
    const isOk = Boolean(data?.status);
    const apiMsg = String(data?.reason || data?.message || '').trim();
    return {
      status: isOk,
      source,
      message:
        apiMsg ||
        (isOk
          ? `Pesan berhasil dikirim otomatis ke WhatsApp (${source === 'tenant' ? 'Nomor Bisnis' : 'Default Platform'}).`
          : `Gagal mengirim pesan WhatsApp otomatis (HTTP ${res.status}).`),
      id: Array.isArray(data?.id) ? (data.id as string[]) : undefined,
    };
  } catch (err: unknown) {
    return {
      status: false,
      source,
      message: err instanceof Error ? err.message : 'Gagal terhubung ke layanan WhatsApp otomatis.',
    };
  }
}

async function sendFonntePlatformEdgeMessage(
  env: PagesEnv,
  targetPhone: string,
  message: string
): Promise<{ status: boolean; message?: string; configured: boolean }> {
  const token = normalizeFonnteToken(env.FONNTE_API_TOKEN);
  if (!token) {
    return {
      status: false,
      configured: false,
      message: 'Layanan WhatsApp OTP Platform (FONNTE_API_TOKEN) belum dikonfigurasi di server.',
    };
  }
  const normalized = normalizeServerPhone(targetPhone);
  if (normalized.length < 9 || normalized.length > 16) {
    return { status: false, configured: true, message: 'Nomor WhatsApp tujuan tidak valid.' };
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
    const data = await parseFonnteEdgeResponse(res);
    const isOk = Boolean(data?.status);
    const apiMsg = String(data?.reason || data?.message || '').trim();
    return {
      status: isOk,
      configured: true,
      message:
        apiMsg ||
        (isOk
          ? 'Kode OTP berhasil dikirim ke WhatsApp melalui Fonnte Platform.'
          : `Gagal mengirim kode OTP via WhatsApp Platform (HTTP ${res.status}).`),
    };
  } catch (err: unknown) {
    return {
      status: false,
      configured: true,
      message: err instanceof Error ? err.message : 'Gagal terhubung ke layanan WhatsApp OTP Platform.',
    };
  }
}

function resolveEdgeTenantTimezone(profile?: Record<string, unknown> | null): string {
  const raw = String(profile?.timezone || '').trim();
  if (raw === 'Asia/Jakarta' || raw === 'Asia/Makassar' || raw === 'Asia/Jayapura') {
    return raw;
  }
  const norm = (v: unknown) =>
    String(v || '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const p = norm(profile?.province);
  const c = norm(profile?.city);
  if (p.includes('MALUKU') || p.includes('PAPUA')) return 'Asia/Jayapura';
  if (
    p.includes('BALI') ||
    p.includes('NUSA TENGGARA') ||
    p.includes('NTB') ||
    p.includes('NTT') ||
    p.includes('KALIMANTAN SELATAN') ||
    p.includes('KALIMANTAN TIMUR') ||
    p.includes('KALIMANTAN UTARA') ||
    p.includes('SULAWESI') ||
    p.includes('GORONTALO')
  ) {
    return 'Asia/Makassar';
  }
  if (p) return 'Asia/Jakarta';
  if (/(AMBON|TUAL|TERNATE|TIDORE|JAYAPURA|SORONG|MANOKWARI|MERAUKE|TIMIKA|MIMIKA|BIAK|NABIRE|WAMENA|FAKFAK|KAIMANA)/.test(c)) {
    return 'Asia/Jayapura';
  }
  if (/(DENPASAR|BADUNG|GIANYAR|UBUD|TABANAN|BULELENG|SINGARAJA|KLUNGKUNG|KARANGASEM|JEMBRANA|BANGLI|MATARAM|LOMBOK|BIMA|SUMBAWA|DOMPU|KUPANG|LABUAN BAJO|MANGGARAI|ENDE|SIKKA|FLORES|SUMBA|BANJARMASIN|BANJARBARU|MARTAPURA|BALIKPAPAN|SAMARINDA|BONTANG|KUTAI|BERAU|TARAKAN|NUNUKAN|BULUNGAN|MAKASSAR|GOWA|MAROS|PAREPARE|PALOPO|BONE|BULUKUMBA|TORAJA|PALU|POSO|BANGGAI|DONGGALA|KENDARI|BAUBAU|KONAWE|KOLAKA|MAMUJU|POLEWALI|MANADO|BITUNG|TOMOHON|MINAHASA|KOTAMOBAGU|GORONTALO)/.test(c)) {
    return 'Asia/Makassar';
  }
  return 'Asia/Jakarta';
}

function getEdgeTimezoneAbbr(profile?: Record<string, unknown> | null): 'WIB' | 'WITA' | 'WIT' {
  const tz = resolveEdgeTenantTimezone(profile);
  if (tz === 'Asia/Makassar') return 'WITA';
  if (tz === 'Asia/Jayapura') return 'WIT';
  return 'WIB';
}

function getEdgeTodayIso(profile?: Record<string, unknown> | null): string {
  const tz = resolveEdgeTenantTimezone(profile);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((part) => part.type === 'year')?.value || '2026';
  const m = parts.find((part) => part.type === 'month')?.value || '01';
  const d = parts.find((part) => part.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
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
  const tzAbbr = getEdgeTimezoneAbbr(profile);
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
    '{serviceName}': String(booking.serviceName || 'Paket Layanan'),
    '{eventDate}': String(booking.eventDate || '-'),
    '{eventTime}': String(booking.eventTime || '06:00'),
    '{timezone}': tzAbbr,
    '{eventLocation}': String(booking.eventLocation || 'Lokasi Acara'),
    '{totalPrice}': formatRp(total),
    '{dpPaid}': formatRp(dpPaid),
    '{remainingPayment}': formatRp(remaining),
    '{lastPaidAmount}': formatRp(dpPaid),
    '{overdueDays}': '0',
    '{atelierName}': String(profile.atelierName || 'Aura Atelier'),
    '{artistName}': String(profile.artistName || 'Tim Pelaksana'),
    '{whatsappNumber}': String(profile.whatsappNumber || '6281234567890'),
    '{orderTrackingLink}': trackingLink,
  };

  let out = templateContent;
  for (const [token, val] of Object.entries(replacements)) {
    out = out.split(token).join(val);
  }
  return out.replace(/\bWIB\b/g, tzAbbr);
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
  const {
    effectiveTenant,
    effectiveTenantId,
    userMatchesDomain,
    domainMatch,
    tenantExists,
    conflictingTenantHeader,
  } = await resolveEffectiveTenantEdge(request, env, url, user);
  if (user.role !== 'Super Admin') {
    if (!domainMatch.isRegistered) {
      return {
        user: null,
        errorStatus: 403,
        errorMessage:
          'Domain atau tenant ini belum terdaftar. Hanya Super Admin yang dapat mengakses.',
      };
    }
    if (!tenantExists) {
      return {
        user: null,
        errorStatus: 403,
        errorMessage: 'Akun Anda tidak lagi terdaftar pada tenant aktif.',
      };
    }
    if (conflictingTenantHeader || !userMatchesDomain) {
      return {
        user: null,
        errorStatus: 403,
        errorMessage: 'Akun Anda tidak terdaftar untuk mengakses domain atau tenant ini.',
      };
    }
    if (effectiveTenant.status === 'suspended') {
      return {
        user: null,
        errorStatus: 403,
        errorMessage: 'Akun bisnis ini sedang dinonaktifkan sementara oleh pengelola platform.',
      };
    }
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

      const domainMatch = await resolveDomainTenantMatchEdge(request, env, url);
      const domainTenant = domainMatch.tenant;
      const users = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);

      // Super Admin may authenticate across any domain/tenant (including unregistered domains)
      const superAdminUser = users.find(
        (u) =>
          u.role === 'Super Admin' &&
          (u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier)
      );
      if (superAdminUser && (await verifyPassword(password, superAdminUser.password_hash))) {
        const token = await createAuthToken(superAdminUser, secret);
        return jsonResponse(
          { token, user: sanitizeUser(superAdminUser) },
          200,
          {
            'Set-Cookie': buildSessionCookieHeader(
              token,
              isHttps,
              Math.floor(TOKEN_TTL_MS / 1000),
              isCrossSiteEdgeRequest(request)
            ),
          }
        );
      }

      // Reject non-Super Admin login on unregistered domains or unknown ?tenant= slugs
      if (!domainMatch.isRegistered) {
        return jsonResponse(
          {
            error: domainMatch.isUnknownSlug
              ? 'Tenant yang dituju tidak ditemukan. Hanya Super Admin yang dapat masuk.'
              : 'Domain ini belum terdaftar pada tenant mana pun. Hanya Super Admin yang dapat masuk.',
          },
          403
        );
      }

      const tenantUser = users.find(
        (u) =>
          u.role !== 'Super Admin' &&
          sanitizeTenantId(u.tenant_id) === domainTenant.id &&
          (u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier)
      );

      if (!tenantUser || !(await verifyPassword(password, tenantUser.password_hash))) {
        return jsonResponse({ error: 'Username/Email atau password salah.' }, 401);
      }

      const tenants = await listTenantsFromEdgeDb(env);
      const userTid = sanitizeTenantId(tenantUser.tenant_id);
      const userTenant = tenants.find((t) => t.id === userTid);
      if (!userTenant && userTid !== 'default') {
        return jsonResponse(
          { error: 'Akun Anda tidak lagi terdaftar pada tenant aktif.' },
          403
        );
      }
      if (userTenant && userTenant.status === 'suspended') {
        return jsonResponse(
          { error: 'Akun bisnis ini sedang dinonaktifkan sementara oleh pengelola platform.' },
          403
        );
      }

      const token = await createAuthToken(tenantUser, secret);
      return jsonResponse(
        { token, user: sanitizeUser(tenantUser) },
        200,
        {
          'Set-Cookie': buildSessionCookieHeader(
            token,
            isHttps,
            Math.floor(TOKEN_TTL_MS / 1000),
            isCrossSiteEdgeRequest(request)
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
      const whatsappRaw = String(body.whatsapp || '').trim();
      const normalizedWhatsapp = whatsappRaw ? normalizeServerPhone(whatsappRaw) : '';
      const password = String(body.password || '');

      if (name.length < 2) return jsonResponse({ error: 'Nama lengkap minimal 2 karakter.' }, 400);
      if (!isValidUsername(username)) {
        return jsonResponse({ error: 'Format username tidak valid (minimal 3 karakter).' }, 400);
      }
      if (!isValidEmail(email)) return jsonResponse({ error: 'Format email tidak valid.' }, 400);
      if (normalizedWhatsapp.length < 9 || normalizedWhatsapp.length > 16) {
        return jsonResponse({ error: 'Nomor WhatsApp aktif wajib diisi (9–16 digit).' }, 400);
      }
      if (password.length < 6) {
        return jsonResponse({ error: 'Password minimal 6 karakter.' }, 400);
      }

      const domainMatch = await resolveDomainTenantMatchEdge(request, env, url);
      if (!domainMatch.isRegistered) {
        return jsonResponse(
          { error: 'Domain atau tenant ini belum terdaftar. Pendaftaran tidak diizinkan.' },
          403
        );
      }
      const domainTenant = domainMatch.tenant;
      if (domainTenant.status === 'suspended') {
        return jsonResponse(
          { error: 'Pendaftaran pada layanan ini sedang dinonaktifkan sementara.' },
          403
        );
      }

      const configRows = await sbSelect(
        sb.url,
        sb.serviceKey,
        'mua_atelier_config',
        `id=eq.${encodeURIComponent(domainTenant.id)}&select=homepage_config`
      ).catch(() => []);
      const hpCfg =
        configRows[0]?.homepage_config && typeof configRows[0].homepage_config === 'object'
          ? (configRows[0].homepage_config as Record<string, unknown>)
          : {};
      if (hpCfg.showClientAuth !== true) {
        return jsonResponse(
          { error: 'Pendaftaran akun client sedang dinonaktifkan.' },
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
        whatsapp: normalizedWhatsapp,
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
            Math.floor(TOKEN_TTL_MS / 1000),
            isCrossSiteEdgeRequest(request)
          ),
        }
      );
    }

    if (subPath === 'auth/forgot-password/request' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) {
        return jsonResponse({ error: 'Database Supabase belum terhubung di server.' }, 503);
      }
      if (!String(env.FONNTE_API_TOKEN || '').trim()) {
        return jsonResponse(
          {
            error:
              'Layanan WhatsApp OTP Platform (FONNTE_API_TOKEN) belum dikonfigurasi oleh pengelola platform.',
          },
          503
        );
      }

      const body = await parseJsonBody(request);
      const rawIdentifier = String(
        body.identifier || body.email || body.username || ''
      ).trim();
      if (!rawIdentifier || rawIdentifier.length > 160) {
        return jsonResponse(
          { error: 'Email, username, atau nomor WhatsApp wajib diisi.' },
          400
        );
      }

      const uniformPayload = {
        ok: true,
        message:
          'Jika akun terdaftar dan memiliki nomor WhatsApp aktif, kode OTP 6 digit telah dikirim. Kode berlaku 5 menit.',
        cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      };

      try {
        const domainMatch = await resolveDomainTenantMatchEdge(request, env, url);
        const allUsers = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);

        let matchedUser = allUsers.find(
          (u) => u.role === 'Super Admin' && matchesEdgeUserIdentifier(u, rawIdentifier)
        );
        if (!matchedUser && domainMatch.isRegistered) {
          matchedUser = allUsers.find(
            (u) =>
              u.role !== 'Super Admin' &&
              sanitizeTenantId(u.tenant_id) === domainMatch.tenant.id &&
              matchesEdgeUserIdentifier(u, rawIdentifier)
          );
        }

        if (!matchedUser) {
          return jsonResponse(uniformPayload, 200, {
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          });
        }

        const targetPhone = normalizeServerPhone(String(matchedUser.whatsapp || ''));
        if (targetPhone.length < 9 || targetPhone.length > 16) {
          return jsonResponse(uniformPayload, 200, {
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          });
        }

        const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const recentRows = await sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_password_resets',
          `user_id=eq.${encodeURIComponent(matchedUser.id)}&created_at=gte.${encodeURIComponent(oneHourAgoIso)}&order=created_at.desc&limit=10`
        );

        if (recentRows.length >= OTP_MAX_REQUESTS_PER_HOUR) {
          return jsonResponse(uniformPayload, 200, {
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          });
        }

        const latest = recentRows[0];
        if (latest?.created_at) {
          const lastMs = Date.parse(String(latest.created_at));
          if (Number.isFinite(lastMs) && Date.now() - lastMs < OTP_COOLDOWN_MS) {
            return jsonResponse(uniformPayload, 200, {
              'Cache-Control': 'no-store, no-cache, must-revalidate',
            });
          }
        }

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const expiresIso = new Date(nowMs + OTP_TTL_MS).toISOString();
        const otpCode = generateOtpCodeEdge();
        const resetId = `pwdreset-${crypto.randomUUID()}`;

        await markUserResetsUsedEdge(sb.url, sb.serviceKey, matchedUser.id, nowIso);
        await sbUpsert(sb.url, sb.serviceKey, 'mua_password_resets', [
          {
            id: resetId,
            user_id: matchedUser.id,
            tenant_id: sanitizeTenantId(matchedUser.tenant_id),
            otp_hash: await hashOtpSecretEdge(otpCode),
            reset_token_hash: null,
            attempts: 0,
            expires_at: expiresIso,
            verified_at: null,
            used_at: null,
            created_at: nowIso,
          },
        ]);

        const brandLabel = domainMatch.tenant?.name || 'Platform';
        const waMsg = [
          `*Kode OTP Reset Kata Sandi*`,
          ``,
          `Halo *${matchedUser.name}*,`,
          `Gunakan kode OTP berikut untuk mengatur ulang kata sandi akun Anda di *${brandLabel}*:`,
          ``,
          `*${otpCode}*`,
          ``,
          `Kode berlaku selama *5 menit* dan hanya dapat digunakan satu kali.`,
          `Jangan bagikan kode ini kepada siapa pun.`,
          `Jika Anda tidak meminta reset kata sandi, abaikan pesan ini.`,
        ].join('\n');

        const sendRes = await sendFonntePlatformEdgeMessage(env, targetPhone, waMsg);
        if (!sendRes.status) {
          await updateResetRowByIdEdge(sb.url, sb.serviceKey, resetId, {
            used_at: new Date().toISOString(),
          }).catch(() => {});
        }

        return jsonResponse(uniformPayload, 200, {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        });
      } catch (err: unknown) {
        if (isMissingResetTableErrorEdge(err)) {
          return jsonResponse(
            {
              error:
                'Tabel mua_password_resets belum tersedia di Supabase. Jalankan SQL migrasi terbaru terlebih dahulu.',
            },
            503
          );
        }
        return jsonResponse({ error: 'Gagal memproses permintaan OTP reset kata sandi.' }, 502);
      }
    }

    if (subPath === 'auth/forgot-password/verify' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) {
        return jsonResponse({ error: 'Database Supabase belum terhubung di server.' }, 503);
      }

      const body = await parseJsonBody(request);
      const rawIdentifier = String(body.identifier || '').trim();
      const otp = String(body.otp || '').replace(/\s+/g, '');

      if (!rawIdentifier || !/^\d{6}$/.test(otp)) {
        return jsonResponse(
          { error: 'Masukkan email/username dan 6 digit kode OTP yang valid.' },
          400
        );
      }

      try {
        const domainMatch = await resolveDomainTenantMatchEdge(request, env, url);
        const allUsers = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);

        let matchedUser = allUsers.find(
          (u) => u.role === 'Super Admin' && matchesEdgeUserIdentifier(u, rawIdentifier)
        );
        if (!matchedUser && domainMatch.isRegistered) {
          matchedUser = allUsers.find(
            (u) =>
              u.role !== 'Super Admin' &&
              sanitizeTenantId(u.tenant_id) === domainMatch.tenant.id &&
              matchesEdgeUserIdentifier(u, rawIdentifier)
          );
        }

        if (!matchedUser) {
          return jsonResponse({ error: 'Kode OTP tidak valid atau sudah kedaluwarsa.' }, 400);
        }

        const activeRows = await sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_password_resets',
          `user_id=eq.${encodeURIComponent(matchedUser.id)}&used_at=is.null&order=created_at.desc&limit=1`
        );
        const row = activeRows[0];
        if (!row || !row.id) {
          return jsonResponse({ error: 'Kode OTP tidak valid atau sudah kedaluwarsa.' }, 400);
        }

        const nowMs = Date.now();
        const expiresMs = Date.parse(String(row.expires_at || ''));
        const attempts = Number(row.attempts || 0);
        if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
          await updateResetRowByIdEdge(sb.url, sb.serviceKey, String(row.id), {
            used_at: new Date(nowMs).toISOString(),
          }).catch(() => {});
          return jsonResponse({ error: 'Kode OTP sudah kedaluwarsa. Silakan minta kode baru.' }, 400);
        }

        if (attempts >= OTP_MAX_ATTEMPTS) {
          await updateResetRowByIdEdge(sb.url, sb.serviceKey, String(row.id), {
            used_at: new Date(nowMs).toISOString(),
          }).catch(() => {});
          return jsonResponse(
            { error: 'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.' },
            400
          );
        }

        const ok = await verifyOtpSecretEdge(otp, String(row.otp_hash || ''));
        if (!ok) {
          const nextAttempts = attempts + 1;
          await updateResetRowByIdEdge(sb.url, sb.serviceKey, String(row.id), {
            attempts: nextAttempts,
            ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { used_at: new Date(nowMs).toISOString() } : {}),
          }).catch(() => {});
          return jsonResponse(
            {
              error:
                nextAttempts >= OTP_MAX_ATTEMPTS
                  ? 'Kode OTP hangus karena 5 kali salah. Silakan minta kode OTP baru.'
                  : `Kode OTP tidak sesuai. Sisa percobaan: ${OTP_MAX_ATTEMPTS - nextAttempts}.`,
            },
            400
          );
        }

        const resetToken = generateResetTokenEdge();
        const nextExpiresIso = new Date(nowMs + OTP_TTL_MS).toISOString();
        await updateResetRowByIdEdge(sb.url, sb.serviceKey, String(row.id), {
          reset_token_hash: await hashOtpSecretEdge(resetToken),
          verified_at: new Date(nowMs).toISOString(),
          expires_at: nextExpiresIso,
        });

        return jsonResponse(
          { ok: true, resetToken, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) },
          200,
          { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
        );
      } catch (err: unknown) {
        if (isMissingResetTableErrorEdge(err)) {
          return jsonResponse(
            {
              error:
                'Tabel mua_password_resets belum tersedia di Supabase. Jalankan SQL migrasi terbaru terlebih dahulu.',
            },
            503
          );
        }
        return jsonResponse({ error: 'Gagal memverifikasi kode OTP.' }, 502);
      }
    }

    if (subPath === 'auth/forgot-password/reset' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) {
        return jsonResponse({ error: 'Database Supabase belum terhubung di server.' }, 503);
      }

      const body = await parseJsonBody(request);
      const rawIdentifier = String(body.identifier || '').trim();
      const resetToken = String(body.resetToken || '').trim();
      const newPassword = String(body.newPassword || '');

      if (!rawIdentifier || !resetToken) {
        return jsonResponse({ error: 'Sesi verifikasi OTP tidak valid.' }, 400);
      }
      if (newPassword.length < 6) {
        return jsonResponse({ error: 'Kata sandi baru minimal 6 karakter.' }, 400);
      }

      try {
        const domainMatch = await resolveDomainTenantMatchEdge(request, env, url);
        const allUsers = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);

        let matchedUser = allUsers.find(
          (u) => u.role === 'Super Admin' && matchesEdgeUserIdentifier(u, rawIdentifier)
        );
        if (!matchedUser && domainMatch.isRegistered) {
          matchedUser = allUsers.find(
            (u) =>
              u.role !== 'Super Admin' &&
              sanitizeTenantId(u.tenant_id) === domainMatch.tenant.id &&
              matchesEdgeUserIdentifier(u, rawIdentifier)
          );
        }

        if (!matchedUser) {
          return jsonResponse(
            { error: 'Sesi reset kata sandi tidak valid atau sudah kedaluwarsa.' },
            400
          );
        }

        const activeRows = await sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_password_resets',
          `user_id=eq.${encodeURIComponent(matchedUser.id)}&used_at=is.null&verified_at=not.is.null&order=created_at.desc&limit=1`
        );
        const row = activeRows[0];
        if (!row || !row.id || !row.reset_token_hash) {
          return jsonResponse(
            { error: 'Sesi reset kata sandi tidak valid atau sudah kedaluwarsa.' },
            400
          );
        }

        const nowMs = Date.now();
        const expiresMs = Date.parse(String(row.expires_at || ''));
        if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
          await updateResetRowByIdEdge(sb.url, sb.serviceKey, String(row.id), {
            used_at: new Date(nowMs).toISOString(),
          }).catch(() => {});
          return jsonResponse(
            { error: 'Sesi reset sudah kedaluwarsa. Silakan ulangi dari awal.' },
            400
          );
        }

        const ok = await verifyOtpSecretEdge(resetToken, String(row.reset_token_hash));
        if (!ok) {
          return jsonResponse({ error: 'Token reset kata sandi tidak valid.' }, 400);
        }

        const nextHash = await hashPassword(newPassword);
        await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [
          { ...matchedUser, password_hash: nextHash },
        ]);
        await markUserResetsUsedEdge(
          sb.url,
          sb.serviceKey,
          matchedUser.id,
          new Date(nowMs).toISOString()
        );

        return jsonResponse(
          {
            ok: true,
            message: 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.',
          },
          200,
          { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
        );
      } catch (err: unknown) {
        if (isMissingResetTableErrorEdge(err)) {
          return jsonResponse(
            {
              error:
                'Tabel mua_password_resets belum tersedia di Supabase. Jalankan SQL migrasi terbaru terlebih dahulu.',
            },
            503
          );
        }
        return jsonResponse({ error: 'Gagal memperbarui kata sandi.' }, 502);
      }
    }

    if (subPath === 'auth/logout' && method === 'POST') {
      const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      });
      for (const cookieHeader of buildClearSessionCookieHeaders()) {
        headers.append('Set-Cookie', cookieHeader);
      }
      return withSecurityHeaders(
        new Response(JSON.stringify({ ok: true }), { status: 200, headers })
      );
    }

    if (subPath === 'auth/me' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) {
        return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401, {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        });
      }
      return jsonResponse(
        { user: sanitizeUser(auth.user), token: auth.token },
        200,
        { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
      );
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
      const scopeAll =
        auth.user.role === 'Super Admin' && url.searchParams.get('scope') === 'all';
      const tid = auth.effectiveTenantId || 'default';
      const allUsers = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);
      const filtered = scopeAll
        ? allUsers
        : allUsers.filter((u) => sanitizeTenantId(u.tenant_id) === tid);
      return jsonResponse({ users: filtered.map(sanitizeUser) });
    }

    if (subPath === 'users' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env)!;
      let targetTid = auth.effectiveTenantId || sanitizeTenantId(auth.user.tenant_id);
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

      if (auth.user.role === 'Super Admin' && body.tenantId !== undefined && role !== 'Super Admin') {
        const requestedTid = sanitizeTenantId(String(body.tenantId || ''));
        const allTenants = await listTenantsFromEdgeDb(env);
        const matchedTenant = allTenants.find((t) => t.id === requestedTid);
        if (!matchedTenant) {
          return jsonResponse({ error: 'Tenant tujuan tidak ditemukan atau tidak valid.' }, 400);
        }
        targetTid = matchedTenant.id;
      } else if (role === 'Super Admin') {
        targetTid = 'default';
      }

      const allUsers = (await sbSelect(sb.url, sb.serviceKey, 'mua_users')) as unknown as StoredUser[];
      const tenantUsers = allUsers.filter((u) => sanitizeTenantId(u.tenant_id) === targetTid);
      if (tenantUsers.some((u) => u.email.toLowerCase() === email)) {
        return jsonResponse({ error: 'Email tersebut sudah terdaftar di tenant ini.' }, 409);
      }
      if (tenantUsers.some((u) => u.username.toLowerCase() === username)) {
        return jsonResponse({ error: 'Username tersebut sudah digunakan di tenant ini.' }, 409);
      }

      const newUser: StoredUser = {
        id: `user-${crypto.randomUUID()}`,
        tenant_id: role === 'Super Admin' ? 'default' : targetTid,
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
        if (nextRole === 'Super Admin') {
          updated.tenant_id = 'default';
        }
      }

      if (auth.user.role === 'Super Admin' && body.tenantId !== undefined && updated.role !== 'Super Admin') {
        const requestedTid = sanitizeTenantId(String(body.tenantId || ''));
        const allTenants = await listTenantsFromEdgeDb(env);
        const matchedTenant = allTenants.find((t) => t.id === requestedTid);
        if (!matchedTenant) {
          return jsonResponse({ error: 'Tenant tujuan tidak ditemukan atau tidak valid.' }, 400);
        }
        const destUsers = allUsers.filter(
          (u) => u.id !== target.id && sanitizeTenantId(u.tenant_id) === matchedTenant.id
        );
        const effectiveEmail =
          body.email !== undefined ? String(body.email).trim().toLowerCase() : updated.email.toLowerCase();
        const effectiveUsername =
          body.username !== undefined
            ? normalizeUsername(String(body.username))
            : updated.username.toLowerCase();
        if (destUsers.some((u) => u.email.toLowerCase() === effectiveEmail)) {
          return jsonResponse({ error: 'Email akun sudah terdaftar di tenant tujuan.' }, 409);
        }
        if (destUsers.some((u) => u.username.toLowerCase() === effectiveUsername)) {
          return jsonResponse({ error: 'Username akun sudah digunakan di tenant tujuan.' }, 409);
        }
        updated.tenant_id = matchedTenant.id;
      }

      const effectiveCheckTid = sanitizeTenantId(updated.tenant_id);
      const effectiveTenantUsers = allUsers.filter(
        (u) => sanitizeTenantId(u.tenant_id) === effectiveCheckTid
      );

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
        if (effectiveTenantUsers.some((u) => u.id !== target.id && u.username.toLowerCase() === username)) {
          return jsonResponse({ error: 'Username sudah digunakan akun lain.' }, 409);
        }
        updated.username = username;
      }
      if (body.email !== undefined) {
        const email = String(body.email).trim().toLowerCase();
        if (!isValidEmail(email)) return jsonResponse({ error: 'Format email tidak valid.' }, 400);
        if (effectiveTenantUsers.some((u) => u.id !== target.id && u.email.toLowerCase() === email)) {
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
        return jsonResponse({ error: 'Nama tenant / bisnis minimal 2 karakter.' }, 400);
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
          { error: 'Format primary domain tidak valid (contoh: bisnisanda.com).' },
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
        return jsonResponse({ error: `Slug tenant "${rawSlug}" sudah digunakan.` }, 409);
      }
      if (requestedTenantCode) {
        const codeConflict = existing.find(
          (t) => normalizeEdgeTenantCode(t.tenantCode) === requestedTenantCode
        );
        if (codeConflict) {
          return jsonResponse(
            {
              error: `Kode tenant "${requestedTenantCode}" sudah dipakai oleh tenant "${codeConflict.name}".`,
            },
            409
          );
        }
      }
      for (const d of domains) {
        const conflictTenant = existing.find((t) => t.domains.includes(d) || t.primaryDomain === d);
        if (conflictTenant) {
          return jsonResponse(
            { error: `Domain "${d}" sudah terhubung ke tenant "${conflictTenant.name}".` },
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
            tagline: 'Layanan Rias & Dekorasi Profesional',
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
        return jsonResponse({ error: 'Nama bisnis minimal 2 karakter.' }, 400);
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
            { error: `Domain "${d}" sudah dipakai oleh tenant "${conflictTenant.name}".` },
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
              error: `Kode tenant "${requestedCode}" sudah dipakai oleh tenant "${codeConflict.name}".`,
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
      const [services, tenants, subMeta, allOrders, platformBilling, contractMeta] =
        await Promise.all([
          readEdgePlatformServices(env),
          listTenantsFromEdgeDb(env),
          readAllEdgeTenantSubscriptions(env),
          readEdgeSubscriptionOrders(env),
          readEdgePlatformBillingConfig(env),
          readEdgeTenantSubscriptionContract(env, effectiveTenantId),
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
        contractMeta,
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

      const [services, tenants, existingOrders, billingCfg] = await Promise.all([
        readEdgePlatformServices(env),
        listTenantsFromEdgeDb(env),
        readEdgeSubscriptionOrders(env),
        readEdgePlatformBillingConfig(env),
      ]);
      const chosen = services.find((s) => s.id === serviceId && s.isActive);
      if (!chosen) {
        return jsonResponse({ error: 'Layanan langganan tidak ditemukan atau sedang nonaktif.' }, 404);
      }
      const supportsMonthly = Boolean(
        (chosen.monthlyPrice && chosen.monthlyPrice > 0) || chosen.billingCycle === 'monthly'
      );
      const supportsYearly = Boolean(
        (chosen.yearlyPrice && chosen.yearlyPrice > 0) || chosen.billingCycle === 'yearly'
      );
      const effectiveCycle: 'monthly' | 'yearly' =
        body.billingCycle === 'yearly' && supportsYearly
          ? 'yearly'
          : body.billingCycle === 'monthly' && supportsMonthly
          ? 'monthly'
          : chosen.billingCycle;

      const minDuration = Math.max(
        1,
        effectiveCycle === 'yearly'
          ? Math.round(
              Number(chosen.yearlyMinDuration) ||
                (chosen.billingCycle === 'yearly' ? chosen.minDuration : 1) ||
                1
            )
          : Math.round(
              Number(chosen.billingCycle === 'monthly' ? chosen.minDuration : 6) || 6
            )
      );
      const requestedDuration = Math.round(Number(body.durationCount) || minDuration);
      if (requestedDuration < minDuration) {
        return jsonResponse(
          {
            error: `Minimal pembelian paket "${chosen.name}" adalah ${minDuration} ${
              effectiveCycle === 'yearly' ? 'tahun' : 'bulan'
            }.`,
          },
          400
        );
      }
      const durationCount = Math.min(60, requestedDuration);
      const rawPrice =
        effectiveCycle === 'yearly'
          ? chosen.yearlyPrice && chosen.yearlyPrice > 0
            ? chosen.yearlyPrice
            : chosen.defaultPrice
          : chosen.monthlyPrice && chosen.monthlyPrice > 0
          ? chosen.monthlyPrice
          : chosen.defaultPrice;
      const unitPrice = Math.max(0, Math.round(rawPrice));
      const totalAmount = unitPrice * durationCount;
      const dpPercentage = clampEdgeInt(billingCfg.dpPercentage, 30, 1, 100);
      const trialDays = clampEdgeInt(billingCfg.trialDays, 3, 1, 30);
      const paymentPlan: 'dp' | 'full' = body.paymentPlan === 'dp' ? 'dp' : 'full';
      const dpAmount = Math.round((totalAmount * dpPercentage) / 100);
      const initialPayAmount = paymentPlan === 'dp' ? dpAmount : totalAmount;

      const tenant = tenants.find((t) => t.id === targetTenantId) || {
        ...DEFAULT_TENANT_RECORD,
        id: targetTenantId,
        slug: targetTenantId,
      };

      const cycleTag = effectiveCycle === 'yearly' ? 'Tahunan' : 'Bulanan';
      const displayServiceName =
        supportsMonthly && supportsYearly && !/bulanan|tahunan/i.test(chosen.name)
          ? `${chosen.name} (${cycleTag})`
          : chosen.name;

      const senderName = typeof body.paymentSenderName === 'string' ? body.paymentSenderName.trim().slice(0, 120) : '';
      const receiptUrl =
        typeof body.paymentReceiptUrl === 'string'
          ? sanitizeEdgeDisplayUrl(body.paymentReceiptUrl) || ''
          : '';
      const hasPaymentProof = Boolean(senderName || receiptUrl);
      const nowIso = new Date().toISOString();
      const initialHistory: EdgeSubscriptionPaymentRecord[] = hasPaymentProof
        ? [
            {
              id: `subpay-${crypto.randomUUID()}`,
              stage: paymentPlan === 'dp' ? 'dp' : 'full',
              amount: initialPayAmount,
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
              status: 'waiting_confirmation',
              submittedAt: nowIso,
            },
          ]
        : [];

      const newOrder: EdgeTenantSubscriptionOrder = {
        id: `subord-${crypto.randomUUID()}`,
        invoiceCode: generateEdgeSubInvoiceCode(existingOrders),
        tenantId: targetTenantId,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
        serviceId: chosen.id,
        serviceCode: chosen.code || chosen.id,
        serviceName: displayServiceName,
        billingCycle: effectiveCycle,
        unitPrice,
        durationCount,
        minDuration,
        amount: totalAmount,
        paymentPlan,
        dpPercentage,
        dpAmount,
        paidAmount: 0,
        remainingAmount: totalAmount,
        trialDays,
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
        paymentHistory: initialHistory,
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
      if (target.status === 'confirmed' && target.remainingAmount <= 0) {
        return jsonResponse({ error: 'Tagihan langganan ini sudah terkonfirmasi lunas dan aktif.' }, 400);
      }
      const hasExistingWaiting = (target.paymentHistory || []).some(
        (p) => p.status === 'waiting_confirmation'
      );
      if (hasExistingWaiting && target.status === 'waiting_confirmation') {
        return jsonResponse({ error: 'Pembayaran sebelumnya sedang menunggu konfirmasi Super Admin.' }, 400);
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
      const receiptUrl =
        typeof body.paymentReceiptUrl === 'string'
          ? sanitizeEdgeDisplayUrl(body.paymentReceiptUrl) || undefined
          : undefined;
      const isPelunasan = target.paidAmount > 0 && target.remainingAmount > 0;
      const chosenPlan: 'dp' | 'full' = isPelunasan
        ? 'full'
        : body.paymentPlan === 'dp' || body.paymentPlan === 'full'
        ? body.paymentPlan
        : target.paymentPlan;
      const stage: EdgeSubscriptionPaymentRecord['stage'] = isPelunasan
        ? 'pelunasan'
        : chosenPlan === 'dp'
        ? 'dp'
        : 'full';
      const payAmount = isPelunasan
        ? target.remainingAmount
        : chosenPlan === 'dp'
        ? target.dpAmount || Math.round((target.amount * (target.dpPercentage || 30)) / 100)
        : target.amount;
      const paymentEntry: EdgeSubscriptionPaymentRecord = {
        id: `subpay-${crypto.randomUUID()}`,
        stage,
        amount: payAmount,
        paymentMethod,
        paymentBankName:
          typeof body.paymentBankName === 'string'
            ? body.paymentBankName.trim().slice(0, 80) || undefined
            : undefined,
        paymentSenderName:
          typeof body.paymentSenderName === 'string'
            ? body.paymentSenderName.trim().slice(0, 120) || undefined
            : undefined,
        paymentReceiptUrl: receiptUrl,
        paymentNotes:
          typeof body.paymentNotes === 'string'
            ? body.paymentNotes.trim().slice(0, 500) || undefined
            : undefined,
        status: 'waiting_confirmation',
        submittedAt: nowIso,
      };
      const updated: EdgeTenantSubscriptionOrder = {
        ...target,
        paymentPlan: isPelunasan ? target.paymentPlan : chosenPlan,
        paymentMethod,
        paymentBankName:
          typeof body.paymentBankName === 'string'
            ? body.paymentBankName.trim().slice(0, 80) || undefined
            : target.paymentBankName,
        paymentSenderName:
          typeof body.paymentSenderName === 'string'
            ? body.paymentSenderName.trim().slice(0, 120) || undefined
            : target.paymentSenderName,
        paymentReceiptUrl: receiptUrl || target.paymentReceiptUrl,
        paymentNotes:
          typeof body.paymentNotes === 'string'
            ? body.paymentNotes.trim().slice(0, 500) || undefined
            : target.paymentNotes,
        status: 'waiting_confirmation',
        paidSubmittedAt: nowIso,
        rejectionReason: undefined,
        paymentHistory: [...(target.paymentHistory || []), paymentEntry],
      };
      await persistEdgeSubscriptionOrders(
        env,
        orders.map((o) => (o.id === target.id ? updated : o))
      );
      return jsonResponse({ ok: true, order: updated });
    }

    if (subPath === 'tenant/subscription-contract/sign' && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Hanya Owner atau Super Admin yang dapat menandatangani kontrak.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database Supabase belum terhubung di server.' }, 503);

      const body = await parseJsonBody(request);
      const { effectiveTenantId } = await resolveEffectiveTenantEdge(request, env, url, auth.user);
      const targetTenantId =
        auth.user.role === 'Super Admin' && typeof body.tenantId === 'string' && body.tenantId.trim()
          ? sanitizeTenantId(body.tenantId)
          : effectiveTenantId;

      const ownerName = String(body.ownerName || '').trim().slice(0, 120);
      const businessName = String(body.businessName || '').trim().slice(0, 120);
      const businessField =
        String(body.businessField || '').trim().slice(0, 160) ||
        'Wedding Decoration & Make Up Artist';
      const whatsappNumber =
        typeof body.whatsappNumber === 'string' && body.whatsappNumber.trim()
          ? body.whatsappNumber.trim().slice(0, 32)
          : undefined;
      const cleanSignature = sanitizeEdgeSignatureUrl(body.clientSignatureDataUrl);
      if (!ownerName) {
        return jsonResponse({ error: 'Nama pemilik wajib diisi sebelum menandatangani kontrak.' }, 400);
      }
      if (!businessName) {
        return jsonResponse({ error: 'Nama website / bisnis wajib diisi.' }, 400);
      }
      if (!cleanSignature) {
        return jsonResponse({ error: 'Gambar tanda tangan digital tidak valid atau terlalu besar.' }, 400);
      }

      const nowIso = new Date().toISOString();
      const [billingCfg, existingContract, orders] = await Promise.all([
        readEdgePlatformBillingConfig(env),
        readEdgeTenantSubscriptionContract(env, targetTenantId),
        readEdgeSubscriptionOrders(env),
      ]);
      const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
      const targetOrder = orderId ? orders.find((o) => o.id === orderId) : undefined;
      if (targetOrder && auth.user.role !== 'Super Admin' && targetOrder.tenantId !== targetTenantId) {
        return jsonResponse({ error: 'Anda tidak memiliki akses ke kontrak tenant lain.' }, 403);
      }

      const contractNumber =
        (typeof body.contractNumber === 'string' ? body.contractNumber.trim().slice(0, 80) : '') ||
        targetOrder?.contractData?.contractNumber ||
        (targetOrder ? `MCD/PNW/${targetOrder.invoiceCode}` : existingContract?.contractNumber) ||
        `MCD/PNW/${targetTenantId.toUpperCase()}/2026`;

      const existingTargetContract = targetOrder ? targetOrder.contractData : existingContract;
      const existingVerStatus =
        existingTargetContract?.verificationStatus ||
        (existingTargetContract?.clientSignatureDataUrl ? 'pending_verification' : undefined);
      if (existingTargetContract?.clientSignatureDataUrl && existingVerStatus !== 'rejected') {
        return jsonResponse(
          {
            error:
              existingVerStatus === 'verified'
                ? 'Kontrak ini sudah ditandatangani, diverifikasi Super Admin, dan terkunci sebagai arsip.'
                : 'Kontrak ini sudah ditandatangani dan terkunci di arsip sambil menunggu verifikasi Super Admin.',
          },
          400
        );
      }

      const nextContract: EdgeSubscriptionContractSignature = {
        contractNumber,
        orderId: targetOrder?.id,
        ownerName,
        businessName,
        businessField,
        whatsappNumber,
        agreementDate: nowIso.split('T')[0],
        clientSignatureDataUrl: cleanSignature,
        clientSignedAt: nowIso,
        clientSignedByName: auth.user.name || ownerName,
        providerSignatureDataUrl:
          targetOrder?.contractData?.providerSignatureDataUrl ||
          existingContract?.providerSignatureDataUrl ||
          billingCfg.providerSignatureDataUrl,
        providerSignedAt:
          targetOrder?.contractData?.providerSignedAt ||
          existingContract?.providerSignedAt ||
          (billingCfg.providerSignatureDataUrl ? nowIso : undefined),
        providerSignedByName:
          targetOrder?.contractData?.providerSignedByName ||
          existingContract?.providerSignedByName ||
          billingCfg.providerName ||
          'Media Creative Digital',
        signatureHash: `SIG-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
        verificationStatus: 'pending_verification',
        verifiedAt: undefined,
        verifiedBy: undefined,
        verificationNotes: undefined,
        rejectedAt: undefined,
        rejectionReason: undefined,
      };

      let updatedOrder: EdgeTenantSubscriptionOrder | undefined;
      if (targetOrder) {
        updatedOrder = { ...targetOrder, contractData: nextContract };
        await persistEdgeSubscriptionOrders(
          env,
          orders.map((o) => (o.id === targetOrder.id ? updatedOrder! : o))
        );
      }

      await persistEdgeTenantContractEntry(env, targetTenantId, nextContract);

      return jsonResponse({ ok: true, contract: nextContract, order: updatedOrder || null });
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
          dpPercentage: body.dpPercentage !== undefined ? Number(body.dpPercentage) : undefined,
          trialDays: body.trialDays !== undefined ? Number(body.trialDays) : undefined,
          providerName: typeof body.providerName === 'string' ? body.providerName : undefined,
          providerTagline: typeof body.providerTagline === 'string' ? body.providerTagline : undefined,
          providerSignatureDataUrl:
            typeof body.providerSignatureDataUrl === 'string'
              ? body.providerSignatureDataUrl
              : undefined,
        });
        return jsonResponse({ ok: true, platformBilling });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan rekening platform.' },
          502
        );
      }
    }

    if (subPath === 'super-admin/seo' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat melihat pengaturan SEO default.' }, 403);
      }
      try {
        const platformSeo = await readEdgePlatformSeoConfig(env);
        return jsonResponse({ platformSeo });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memuat pengaturan SEO default platform.' },
          502
        );
      }
    }

    if (subPath === 'super-admin/seo' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse(
          { error: 'Hanya Super Admin yang dapat mengubah pengaturan SEO default platform.' },
          403
        );
      }
      const body = await parseJsonBody(request);
      try {
        const platformSeo = await writeEdgePlatformSeoConfig(
          env,
          {
            defaultOgImage: typeof body.defaultOgImage === 'string' ? body.defaultOgImage : '',
            defaultTitleSuffix:
              typeof body.defaultTitleSuffix === 'string' ? body.defaultTitleSuffix : '',
          },
          auth.user.name || auth.user.email || 'Super Admin'
        );
        return jsonResponse({ ok: true, platformSeo });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan SEO default platform.' },
          502
        );
      }
    }

    if (subPath === 'platform/document-templates' && method === 'GET') {
      try {
        const documentTemplates = await readEdgePlatformDocumentTemplatesConfig(env);
        return jsonResponse({ documentTemplates });
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memuat template dokumen platform.' },
          502
        );
      }
    }

    if (subPath === 'super-admin/document-templates' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse(
          { error: 'Hanya Super Admin yang dapat mengubah template dokumen global platform.' },
          403
        );
      }
      const body = await parseJsonBody(request);
      try {
        const documentTemplates = await writeEdgePlatformDocumentTemplatesConfig(
          env,
          body,
          auth.user.name || auth.user.email || 'Super Admin'
        );
        return jsonResponse({ ok: true, documentTemplates });
      } catch (err: unknown) {
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menyimpan template dokumen global platform.',
          },
          502
        );
      }
    }

    if (
      subPath.startsWith('super-admin/subscription-orders/') &&
      subPath.endsWith('/sign-contract') &&
      method === 'POST'
    ) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse(
          { error: 'Hanya Super Admin yang dapat menandatangani kontrak penyedia layanan.' },
          403
        );
      }
      const orderId = decodeURIComponent(
        subPath.slice('super-admin/subscription-orders/'.length, -'/sign-contract'.length)
      ).trim();
      const body = await parseJsonBody(request);
      const cleanSig = sanitizeEdgeSignatureUrl(body.providerSignatureDataUrl);
      if (!cleanSig) {
        return jsonResponse({ error: 'Gambar tanda tangan digital penyedia layanan tidak valid.' }, 400);
      }
      const [orders, billingCfg] = await Promise.all([
        readEdgeSubscriptionOrders(env),
        readEdgePlatformBillingConfig(env),
      ]);
      const target = orders.find((o) => o.id === orderId);
      if (!target) return jsonResponse({ error: 'Order langganan tidak ditemukan.' }, 404);
      const nowIso = new Date().toISOString();
      const baseContract: EdgeSubscriptionContractSignature = target.contractData || {
        contractNumber: `MCD/PNW/${target.invoiceCode}`,
        orderId: target.id,
        ownerName: target.submittedByName || target.tenantName,
        businessName: target.tenantName,
        businessField: 'Wedding Decoration & Make Up Artist',
        agreementDate: nowIso.split('T')[0],
      };
      const updatedContract: EdgeSubscriptionContractSignature = {
        ...baseContract,
        orderId: target.id,
        providerSignatureDataUrl: cleanSig,
        providerSignedAt: nowIso,
        providerSignedByName: auth.user.name || billingCfg.providerName || 'Media Creative Digital',
        signatureHash:
          baseContract.signatureHash ||
          `SIG-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
      };
      const updatedOrder: EdgeTenantSubscriptionOrder = {
        ...target,
        contractData: updatedContract,
      };
      await persistEdgeSubscriptionOrders(
        env,
        orders.map((o) => (o.id === target.id ? updatedOrder : o))
      );
      const tenantSnap = await readEdgeTenantSubscriptionContract(env, target.tenantId);
      if (
        tenantSnap &&
        (tenantSnap.orderId === target.id ||
          tenantSnap.contractNumber === updatedContract.contractNumber)
      ) {
        await persistEdgeTenantContractEntry(env, target.tenantId, updatedContract);
      }
      return jsonResponse({ ok: true, order: updatedOrder });
    }

    if (subPath === 'super-admin/contracts' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat melihat List Kontrak.' }, 403);
      }
      try {
        const result = await listEdgeContractsForSuperAdmin(env);
        return jsonResponse(result);
      } catch (err: unknown) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memuat daftar kontrak tenant.' },
          502
        );
      }
    }

    if (
      subPath.startsWith('super-admin/contracts/') &&
      subPath.endsWith('/verify') &&
      method === 'POST'
    ) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat memverifikasi kontrak.' }, 403);
      }
      const key = decodeURIComponent(
        subPath.slice('super-admin/contracts/'.length, -'/verify'.length)
      ).trim();
      const body = await parseJsonBody(request);
      const nowIso = new Date().toISOString();
      const billingCfg = await readEdgePlatformBillingConfig(env);
      const verifiedBy = String(auth.user.name || 'Super Admin').trim().slice(0, 120);
      const verificationNotes =
        typeof body.verificationNotes === 'string' && body.verificationNotes.trim()
          ? body.verificationNotes.trim().slice(0, 500)
          : undefined;
      const customProviderSig =
        typeof body.providerSignatureDataUrl === 'string'
          ? sanitizeEdgeSignatureUrl(body.providerSignatureDataUrl)
          : undefined;

      if (key.startsWith('order:')) {
        const orderId = key.slice('order:'.length);
        const orders = await readEdgeSubscriptionOrders(env);
        const target = orders.find((o) => o.id === orderId);
        if (!target) return jsonResponse({ error: 'Kontrak order tidak ditemukan.' }, 404);
        const base = target.contractData;
        if (!base?.clientSignatureDataUrl) {
          return jsonResponse({ error: 'Kontrak ini belum ditandatangani oleh Owner bisnis.' }, 400);
        }
        const providerSig =
          customProviderSig || base.providerSignatureDataUrl || billingCfg.providerSignatureDataUrl;
        const updatedContract: EdgeSubscriptionContractSignature = {
          ...base,
          orderId: target.id,
          verificationStatus: 'verified',
          verifiedAt: nowIso,
          verifiedBy,
          verificationNotes,
          rejectedAt: undefined,
          rejectionReason: undefined,
          providerSignatureDataUrl: providerSig,
          providerSignedAt: providerSig ? base.providerSignedAt || nowIso : base.providerSignedAt,
          providerSignedByName:
            base.providerSignedByName || billingCfg.providerName || 'Media Creative Digital',
          signatureHash:
            base.signatureHash ||
            `SIG-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
        };
        const updatedOrder: EdgeTenantSubscriptionOrder = {
          ...target,
          contractData: updatedContract,
        };
        await persistEdgeSubscriptionOrders(
          env,
          orders.map((o) => (o.id === target.id ? updatedOrder : o))
        );
        const tenantSnap = await readEdgeTenantSubscriptionContract(env, target.tenantId);
        if (
          !tenantSnap ||
          tenantSnap.orderId === target.id ||
          tenantSnap.contractNumber === updatedContract.contractNumber
        ) {
          await persistEdgeTenantContractEntry(env, target.tenantId, updatedContract);
        }
        const { contracts } = await listEdgeContractsForSuperAdmin(env);
        const refreshed = contracts.find((c) => c.key === key);
        return jsonResponse({ ok: true, contract: refreshed });
      }

      if (key.startsWith('tenant:')) {
        const tid = sanitizeTenantId(key.slice('tenant:'.length));
        const base = await readEdgeTenantSubscriptionContract(env, tid);
        if (!base || !base.clientSignatureDataUrl) {
          return jsonResponse({ error: 'Kontrak tenant belum ditandatangani oleh Owner bisnis.' }, 400);
        }
        const providerSig =
          customProviderSig || base.providerSignatureDataUrl || billingCfg.providerSignatureDataUrl;
        const updatedContract: EdgeSubscriptionContractSignature = {
          ...base,
          verificationStatus: 'verified',
          verifiedAt: nowIso,
          verifiedBy,
          verificationNotes,
          rejectedAt: undefined,
          rejectionReason: undefined,
          providerSignatureDataUrl: providerSig,
          providerSignedAt: providerSig ? base.providerSignedAt || nowIso : base.providerSignedAt,
          providerSignedByName:
            base.providerSignedByName || billingCfg.providerName || 'Media Creative Digital',
          signatureHash:
            base.signatureHash ||
            `SIG-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
        };
        await persistEdgeTenantContractEntry(env, tid, updatedContract);
        if (updatedContract.orderId) {
          const orders = await readEdgeSubscriptionOrders(env);
          const linked = orders.find((o) => o.id === updatedContract.orderId);
          if (linked) {
            await persistEdgeSubscriptionOrders(
              env,
              orders.map((o) => (o.id === linked.id ? { ...o, contractData: updatedContract } : o))
            );
          }
        }
        const { contracts } = await listEdgeContractsForSuperAdmin(env);
        const refreshed = contracts.find((c) => c.key === key);
        return jsonResponse({ ok: true, contract: refreshed });
      }

      return jsonResponse({ error: 'Format kunci kontrak tidak valid.' }, 400);
    }

    if (
      subPath.startsWith('super-admin/contracts/') &&
      subPath.endsWith('/reject') &&
      method === 'POST'
    ) {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat menolak kontrak.' }, 403);
      }
      const key = decodeURIComponent(
        subPath.slice('super-admin/contracts/'.length, -'/reject'.length)
      ).trim();
      const body = await parseJsonBody(request);
      const nowIso = new Date().toISOString();
      const rejectionReason =
        (typeof body.reason === 'string' && body.reason.trim().slice(0, 500)) ||
        'Tanda tangan atau data identitas perlu diperbaiki oleh Owner bisnis.';

      if (key.startsWith('order:')) {
        const orderId = key.slice('order:'.length);
        const orders = await readEdgeSubscriptionOrders(env);
        const target = orders.find((o) => o.id === orderId);
        if (!target || !target.contractData?.clientSignatureDataUrl) {
          return jsonResponse({ error: 'Kontrak order yang dapat ditolak tidak ditemukan.' }, 404);
        }
        const updatedContract: EdgeSubscriptionContractSignature = {
          ...target.contractData,
          verificationStatus: 'rejected',
          rejectedAt: nowIso,
          rejectionReason,
          verifiedAt: undefined,
          verifiedBy: undefined,
        };
        const updatedOrder: EdgeTenantSubscriptionOrder = {
          ...target,
          contractData: updatedContract,
        };
        await persistEdgeSubscriptionOrders(
          env,
          orders.map((o) => (o.id === target.id ? updatedOrder : o))
        );
        const tenantSnap = await readEdgeTenantSubscriptionContract(env, target.tenantId);
        if (
          tenantSnap &&
          (tenantSnap.orderId === target.id ||
            tenantSnap.contractNumber === updatedContract.contractNumber)
        ) {
          await persistEdgeTenantContractEntry(env, target.tenantId, updatedContract);
        }
        const { contracts } = await listEdgeContractsForSuperAdmin(env);
        const refreshed = contracts.find((c) => c.key === key);
        return jsonResponse({ ok: true, contract: refreshed });
      }

      if (key.startsWith('tenant:')) {
        const tid = sanitizeTenantId(key.slice('tenant:'.length));
        const base = await readEdgeTenantSubscriptionContract(env, tid);
        if (!base || !base.clientSignatureDataUrl) {
          return jsonResponse({ error: 'Kontrak tenant yang dapat ditolak tidak ditemukan.' }, 404);
        }
        const updatedContract: EdgeSubscriptionContractSignature = {
          ...base,
          verificationStatus: 'rejected',
          rejectedAt: nowIso,
          rejectionReason,
          verifiedAt: undefined,
          verifiedBy: undefined,
        };
        await persistEdgeTenantContractEntry(env, tid, updatedContract);
        if (updatedContract.orderId) {
          const orders = await readEdgeSubscriptionOrders(env);
          const linked = orders.find((o) => o.id === updatedContract.orderId);
          if (linked) {
            await persistEdgeSubscriptionOrders(
              env,
              orders.map((o) => (o.id === linked.id ? { ...o, contractData: updatedContract } : o))
            );
          }
        }
        const { contracts } = await listEdgeContractsForSuperAdmin(env);
        const refreshed = contracts.find((c) => c.key === key);
        return jsonResponse({ ok: true, contract: refreshed });
      }

      return jsonResponse({ error: 'Format kunci kontrak tidak valid.' }, 400);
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
      const [orders, billingCfg] = await Promise.all([
        readEdgeSubscriptionOrders(env),
        readEdgePlatformBillingConfig(env),
      ]);
      const target = orders.find((o) => o.id === orderId);
      if (!target) {
        return jsonResponse({ error: 'Order langganan tidak ditemukan.' }, 404);
      }
      try {
        const nowIso = new Date().toISOString();
        const confirmedBy = auth.user.name || 'Super Admin';
        const history = [...(target.paymentHistory || [])];
        const waitingIdx = history.findIndex((p) => p.status === 'waiting_confirmation');
        const pendingPayment = waitingIdx >= 0 ? history[waitingIdx] : null;
        const effectiveStage: EdgeSubscriptionPaymentRecord['stage'] = pendingPayment
          ? pendingPayment.stage
          : target.paidAmount > 0 && target.remainingAmount > 0
          ? 'pelunasan'
          : target.paymentPlan === 'dp'
          ? 'dp'
          : 'full';
        const payAmount = pendingPayment
          ? pendingPayment.amount
          : effectiveStage === 'pelunasan'
          ? target.remainingAmount
          : effectiveStage === 'dp'
          ? target.dpAmount || Math.round((target.amount * (target.dpPercentage || 30)) / 100)
          : target.amount;

        const newPaidAmount = Math.min(target.amount, (target.paidAmount || 0) + payAmount);
        const newRemainingAmount = Math.max(0, target.amount - newPaidAmount);
        const isNowFull = newRemainingAmount <= 0 || effectiveStage === 'full' || effectiveStage === 'pelunasan';
        const effectiveTrialDays = clampEdgeInt(target.trialDays || billingCfg.trialDays, 3, 1, 30);

        if (waitingIdx >= 0) {
          history[waitingIdx] = {
            ...history[waitingIdx],
            status: 'confirmed',
            confirmedAt: nowIso,
            confirmedBy,
            rejectionReason: undefined,
          };
        } else {
          history.push({
            id: `subpay-${crypto.randomUUID()}`,
            stage: effectiveStage,
            amount: payAmount,
            paymentMethod: target.paymentMethod,
            paymentBankName: target.paymentBankName,
            paymentSenderName: target.paymentSenderName,
            paymentReceiptUrl: target.paymentReceiptUrl,
            paymentNotes: target.paymentNotes,
            status: 'confirmed',
            submittedAt: target.paidSubmittedAt || nowIso,
            confirmedAt: nowIso,
            confirmedBy,
          });
        }

        const result = await subscribeEdgeTenantToService(env, target.tenantId, target.serviceId, {
          durationCount: target.durationCount,
          billingCycle: target.billingCycle,
          unitPrice: target.unitPrice,
          serviceName: target.serviceName,
          mode: isNowFull ? 'active' : 'trial',
          trialDays: effectiveTrialDays,
          paidAmount: isNowFull ? target.amount : newPaidAmount,
          remainingAmount: isNowFull ? 0 : newRemainingAmount,
          totalAmount: target.amount,
          activeOrderId: target.id,
        });

        const updatedOrder: EdgeTenantSubscriptionOrder = {
          ...target,
          paidAmount: isNowFull ? target.amount : newPaidAmount,
          remainingAmount: isNowFull ? 0 : newRemainingAmount,
          status: isNowFull ? 'confirmed' : 'trial_active',
          trialStartedAt: !isNowFull ? nowIso : target.trialStartedAt,
          trialEndsAt: !isNowFull ? result.subscription.expiresAt : target.trialEndsAt,
          dpConfirmedAt: !isNowFull ? nowIso : target.dpConfirmedAt,
          confirmedAt: isNowFull ? nowIso : target.confirmedAt,
          confirmedBy,
          rejectionReason: undefined,
          activatedExpiresAt: result.subscription.expiresAt,
          paymentHistory: history,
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
      if (target.status === 'confirmed' && target.remainingAmount <= 0) {
        return jsonResponse(
          { error: 'Order yang sudah terkonfirmasi lunas tidak dapat ditolak.' },
          400
        );
      }
      const body = await parseJsonBody(request);
      const cleanReason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 300)
          : 'Bukti pembayaran belum sesuai. Silakan periksa dan kirim ulang bukti transfer.';
      const history = [...(target.paymentHistory || [])];
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].status === 'waiting_confirmation') {
          history[i] = { ...history[i], status: 'rejected', rejectionReason: cleanReason };
          break;
        }
      }
      const hasConfirmedDp = target.paidAmount > 0 && target.remainingAmount > 0;
      const updatedOrder: EdgeTenantSubscriptionOrder = {
        ...target,
        status: hasConfirmedDp ? 'trial_active' : 'rejected',
        rejectionReason: cleanReason,
        paymentHistory: history,
      };
      await persistEdgeSubscriptionOrders(
        env,
        orders.map((o) => (o.id === target.id ? updatedOrder : o))
      );
      return jsonResponse({ ok: true, order: updatedOrder });
    }

    // 3. PERSISTENT STORE ROUTES (DIRECT SUPABASE ONLY)
    const isCrRefundExpenseRecord = (exp?: Record<string, unknown> | null): boolean => {
      if (!exp) return false;
      return (
        Boolean(exp.isCancellationRefund) ||
        String(exp.expenseCode || '').trim().toUpperCase().startsWith('CR')
      );
    };

    const buildLinkedExpenseTxId = (expenseId: string): string => `tx_exp_${expenseId}`;

    const sbDeleteTxByIdAndTenant = async (
      safeUrl: string,
      apiKey: string,
      txId: string,
      tenantId: string
    ): Promise<void> => {
      const res = await fetch(
        `${safeUrl}/rest/v1/mua_payment_transactions?id=eq.${encodeURIComponent(txId)}&tenant_id=eq.${encodeURIComponent(sanitizeTenantId(tenantId))}`,
        {
          method: 'DELETE',
          headers: {
            apikey: apiKey,
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        }
      );
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`Gagal hapus transaksi kas expense (${res.status}): ${txt.slice(0, 140)}`);
      }
    };

    const buildEdgePaidExpenseCashTx = (
      exp: Record<string, unknown>,
      cashAccounts: Array<Record<string, unknown>>,
      existingTx: Record<string, unknown> | undefined,
      usedReceiptCodes: Set<string>,
      nowIso: string
    ): Record<string, unknown> | null => {
      const expId = String(exp.id || '').trim();
      const amount = Math.max(0, Math.round(Number(exp.amount) || 0));
      if (!expId || amount <= 0 || isCrRefundExpenseRecord(exp) || exp.status !== 'paid') {
        return null;
      }
      const requestedAccId = String(exp.cashAccountId || '').trim();
      const requestedAccName = String(exp.accountName || '').trim().toLowerCase();
      const matchedAcc =
        (requestedAccId
          ? cashAccounts.find((a) => String(a.id || '') === requestedAccId)
          : undefined) ||
        (requestedAccName
          ? cashAccounts.find((a) => String(a.name || '').trim().toLowerCase() === requestedAccName)
          : undefined) ||
        cashAccounts[0];
      if (!matchedAcc) return null;

      const txId = buildLinkedExpenseTxId(expId);
      let receiptCode = String(existingTx?.receiptCode || '').trim();
      if (!receiptCode) {
        const baseCode =
          String(exp.expenseCode || '').trim() ||
          `CE-${String(exp.date || nowIso.slice(0, 10)).replace(/-/g, '')}-${expId.slice(-4).toUpperCase()}`;
        if (!usedReceiptCodes.has(baseCode)) {
          receiptCode = baseCode;
        } else {
          const suffix =
            expId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() ||
            String(Date.now()).slice(-6);
          let candidate = `${baseCode}-${suffix}`;
          let counter = 1;
          while (usedReceiptCodes.has(candidate)) {
            candidate = `${baseCode}-${suffix}-${counter++}`;
          }
          receiptCode = candidate;
        }
      }
      usedReceiptCodes.add(receiptCode);

      const accType = String(matchedAcc.type || 'cash');
      const method = accType === 'bank' ? 'Transfer Bank' : accType === 'qris' ? 'QRIS' : 'Tunai';
      const title = String(exp.title || 'Claim Expense').trim();
      const desc = String(exp.description || '').trim();
      const codeLabel = String(exp.expenseCode || receiptCode).trim();
      const notes = `${[title, desc].filter(Boolean).join(' — ')}${codeLabel ? ` (${codeLabel})` : ''}`;

      return {
        id: txId,
        receiptCode,
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(exp.date || '').trim())
          ? String(exp.date).trim()
          : nowIso.slice(0, 10),
        accountId: String(matchedAcc.id || ''),
        accountName: String(matchedAcc.name || 'Kas'),
        direction: 'out',
        category: 'operasional',
        amount,
        method,
        notes: notes.slice(0, 500),
        verificationStatus: 'verified',
        receiptUrl: sanitizeEdgeDisplayUrl(exp.receiptUrl, { allowPdfDataUrl: false }),
        submittedBy: exp.submittedBy ? String(exp.submittedBy) : undefined,
        verifiedBy: exp.paidBy ? String(exp.paidBy) : exp.approvedBy ? String(exp.approvedBy) : undefined,
        verifiedAt: exp.paidAt ? String(exp.paidAt) : nowIso,
        createdAt: String(existingTx?.createdAt || exp.paidAt || exp.createdAt || nowIso),
      };
    };

    const buildReversalExpenseTxId = (expenseId: string): string => `tx_exp_rev_${expenseId}`;

    const buildEdgeReversalExpenseCashTx = (
      exp: Record<string, unknown>,
      origTx: Record<string, unknown>,
      existingRevTx: Record<string, unknown> | undefined,
      usedReceiptCodes: Set<string>,
      nowIso: string
    ): Record<string, unknown> | null => {
      const expId = String(exp.id || '').trim();
      const amount = Math.max(0, Math.round(Number(origTx.amount) || 0));
      if (!expId || amount <= 0 || isCrRefundExpenseRecord(exp) || exp.status !== 'deleted') {
        return null;
      }
      const revTxId = buildReversalExpenseTxId(expId);
      let receiptCode = String(existingRevTx?.receiptCode || '').trim();
      if (!receiptCode) {
        const origCode = String(origTx.receiptCode || exp.expenseCode || expId.slice(-6).toUpperCase()).trim();
        const baseCode = origCode.startsWith('RV-') ? origCode : `RV-${origCode}`;
        if (!usedReceiptCodes.has(baseCode)) {
          receiptCode = baseCode;
        } else {
          const suffix =
            expId.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() ||
            String(Date.now()).slice(-6);
          let candidate = `${baseCode}-${suffix}`;
          let counter = 1;
          while (usedReceiptCodes.has(candidate)) {
            candidate = `${baseCode}-${suffix}-${counter++}`;
          }
          receiptCode = candidate;
        }
      }
      usedReceiptCodes.add(receiptCode);

      const deletedAt = typeof exp.deletedAt === 'string' && exp.deletedAt ? exp.deletedAt : nowIso;
      const revDate = /^\d{4}-\d{2}-\d{2}/.test(deletedAt)
        ? deletedAt.slice(0, 10)
        : nowIso.slice(0, 10);
      const title = String(exp.title || 'Claim Expense').trim();
      const codeLabel = String(exp.expenseCode || origTx.receiptCode || '').trim();
      const reason = String(exp.deletedReason || '').trim();
      const notes =
        `Reversal Hapus Claim Expense: ${title}` +
        (codeLabel ? ` (${codeLabel})` : '') +
        (reason ? ` — Alasan: ${reason}` : '');

      return {
        id: revTxId,
        receiptCode,
        date: revDate,
        accountId: String(origTx.accountId || ''),
        accountName: String(origTx.accountName || 'Kas'),
        direction: 'in',
        category: 'operasional',
        amount,
        method: String(origTx.method || 'Tunai'),
        notes: notes.slice(0, 500),
        verificationStatus: 'verified',
        submittedBy: exp.deletedBy ? String(exp.deletedBy) : undefined,
        verifiedBy: exp.deletedBy ? String(exp.deletedBy) : undefined,
        verifiedAt: deletedAt,
        createdAt: String(existingRevTx?.createdAt || deletedAt),
      };
    };

    const syncEdgePaidExpensesToLedger = async (
      safeUrl: string,
      serviceKey: string,
      tid: string,
      nextExpenses: Array<Record<string, unknown>>,
      prevExpenses: Array<Record<string, unknown>>,
      options?: { backfillMissingOnly?: boolean }
    ): Promise<{
      syncedExpenseTxs: Array<Record<string, unknown>>;
      deletedExpenseTxIds: string[];
    }> => {
      const backfillOnly = Boolean(options?.backfillMissingOnly);
      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [cashRows, allTxCodes, tenantTxRows] = await Promise.all([
        sbSelect(safeUrl, serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
        sbSelect(safeUrl, serviceKey, 'mua_payment_transactions', 'select=id,receipt_code').catch(() => []),
        sbSelect(safeUrl, serviceKey, 'mua_payment_transactions', tenantFilter).catch(() => []),
      ]);
      const cashAccounts = cashRows.map(mapRowToCashAccount) as Array<Record<string, unknown>>;
      const existingTenantTxs = tenantTxRows.map(mapRowToTx) as Array<Record<string, unknown>>;
      const existingTxById = new Map<string, Record<string, unknown>>();
      for (const tx of existingTenantTxs) {
        if (tx.id) existingTxById.set(String(tx.id), tx);
      }
      const usedReceiptCodes = new Set<string>();
      for (const row of allTxCodes) {
        if (row?.receipt_code) usedReceiptCodes.add(String(row.receipt_code).trim());
      }

      const nowIso = new Date().toISOString();
      const toUpsert: Array<Record<string, unknown>> = [];
      const desiredTxIds = new Set<string>();

      for (const exp of nextExpenses) {
        if (!exp || typeof exp !== 'object' || isCrRefundExpenseRecord(exp)) continue;
        const expId = String(exp.id || '').trim();
        if (!expId) continue;

        if (exp.status === 'deleted') {
          const origTxId = buildLinkedExpenseTxId(expId);
          const origTx = existingTxById.get(origTxId);
          if (origTx) {
            desiredTxIds.add(origTxId);
            const revTxId = buildReversalExpenseTxId(expId);
            desiredTxIds.add(revTxId);
            const existingRevTx = existingTxById.get(revTxId);
            if (!existingRevTx) {
              const revBuilt = buildEdgeReversalExpenseCashTx(
                exp,
                origTx,
                existingRevTx,
                usedReceiptCodes,
                nowIso
              );
              if (revBuilt) toUpsert.push(revBuilt);
            }
          }
          continue;
        }

        if (exp.status !== 'paid') continue;

        const txId = buildLinkedExpenseTxId(expId);
        desiredTxIds.add(txId);
        const existingTx = existingTxById.get(txId);
        if (backfillOnly && existingTx) continue;

        const built = buildEdgePaidExpenseCashTx(exp, cashAccounts, existingTx, usedReceiptCodes, nowIso);
        if (!built) continue;

        const hasChanged =
          !existingTx ||
          existingTx.accountId !== built.accountId ||
          existingTx.amount !== built.amount ||
          existingTx.date !== built.date ||
          existingTx.notes !== built.notes ||
          existingTx.accountName !== built.accountName ||
          existingTx.direction !== 'out' ||
          existingTx.verificationStatus !== 'verified' ||
          existingTx.receiptUrl !== built.receiptUrl;

        if (hasChanged) toUpsert.push(built);
      }

      if (toUpsert.length > 0) {
        await sbUpsert(
          safeUrl,
          serviceKey,
          'mua_payment_transactions',
          toUpsert.map((tx) => mapTxToRow(tx, tid))
        );
      }

      const deletedExpenseTxIds: string[] = [];
      if (!backfillOnly) {
        const candidateDeleteIds = new Set<string>();
        for (const exp of prevExpenses) {
          if (!exp || typeof exp !== 'object' || isCrRefundExpenseRecord(exp)) continue;
          const expId = String(exp.id || '').trim();
          if (!expId) continue;
          const txId = buildLinkedExpenseTxId(expId);
          if (!desiredTxIds.has(txId) && existingTxById.has(txId)) {
            candidateDeleteIds.add(txId);
          }
        }
        for (const exp of nextExpenses) {
          if (!exp || typeof exp !== 'object' || isCrRefundExpenseRecord(exp)) continue;
          const expId = String(exp.id || '').trim();
          if (!expId || exp.status === 'paid' || exp.status === 'deleted') continue;
          const txId = buildLinkedExpenseTxId(expId);
          if (existingTxById.has(txId)) {
            candidateDeleteIds.add(txId);
          }
        }
        for (const delId of candidateDeleteIds) {
          await sbDeleteTxByIdAndTenant(safeUrl, serviceKey, delId, tid);
          deletedExpenseTxIds.push(delId);
        }
      }

      return { syncedExpenseTxs: toUpsert, deletedExpenseTxIds };
    };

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
          databaseError: 'Akun bisnis ini sedang dinonaktifkan sementara oleh pengelola platform.',
          appVersion: 'V1.0.12',
          data: {},
        });
      }

      if (!sb) {
        return jsonResponse({
          roleScope: isStaff ? 'staff' : isClient ? 'client' : 'public',
          databaseConnected: false,
          tenant: tenantSummary,
          databaseError:
            authUser?.role === 'Super Admin'
              ? 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diatur di Secrets Cloudflare Pages.'
              : 'Layanan sedang disiapkan. Silakan coba beberapa saat lagi.',
          appVersion: 'V1.0.12',
          data: {},
        });
      }

      const [db, integrations, globalDocumentTemplates, platformSeo] = await Promise.all([
        pullAllFromSupabase(sb.url, sb.serviceKey, effectiveTenantId),
        readIntegrationConfig(env, effectiveTenantId),
        readEdgePlatformDocumentTemplatesConfig(env),
        readEdgePlatformSeoConfig(env),
      ]);
      const latestBuiltInVersion = 'V1.0.14';
      const storedTopVersion =
        Array.isArray(integrations.changelogs) && integrations.changelogs[0]?.version
          ? String(integrations.changelogs[0].version).trim()
          : '';
      const appVersion =
        storedTopVersion &&
        compareEdgeVersionsDesc(storedTopVersion, latestBuiltInVersion) <= 0
          ? storedTopVersion
          : latestBuiltInVersion;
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
        try {
          const staffExpenses = Array.isArray(db.expenses)
            ? (db.expenses as Array<Record<string, unknown>>)
            : [];
          const staffTxs = Array.isArray(db.paymentTransactions)
            ? (db.paymentTransactions as Array<Record<string, unknown>>)
            : [];
          const existingTxIdSet = new Set(staffTxs.map((t) => String(t?.id || '')));
          const hasMissingPaidExpTx = staffExpenses.some((e) => {
            if (!e || typeof e !== 'object' || isCrRefundExpenseRecord(e) || !e.id) return false;
            const id = String(e.id);
            const linkedId = buildLinkedExpenseTxId(id);
            if (e.status === 'paid' && Number(e.amount) > 0 && !existingTxIdSet.has(linkedId)) {
              return true;
            }
            if (
              e.status === 'deleted' &&
              existingTxIdSet.has(linkedId) &&
              !existingTxIdSet.has(buildReversalExpenseTxId(id))
            ) {
              return true;
            }
            return false;
          });
          if (hasMissingPaidExpTx) {
            const { syncedExpenseTxs } = await syncEdgePaidExpensesToLedger(
              sb.url,
              sb.serviceKey,
              effectiveTenantId,
              staffExpenses,
              [],
              { backfillMissingOnly: true }
            );
            if (syncedExpenseTxs.length > 0) {
              const merged = [...staffTxs];
              for (const tx of syncedExpenseTxs) {
                const idx = merged.findIndex((m) => String(m?.id || '') === String(tx.id));
                if (idx >= 0) merged[idx] = tx;
                else merged.unshift(tx);
              }
              (db as Record<string, unknown>).paymentTransactions = merged;
            }
          }
        } catch (backfillErr) {
          console.error('[Edge Expense Ledger Backfill]', backfillErr);
        }

        const isSuperAdminCaller = authUser?.role === 'Super Admin';
        return jsonResponse({
          roleScope: 'staff',
          databaseConnected: true,
          tenant: tenantSummary,
          appVersion,
          globalDocumentTemplates,
          platformSeo,
          tenantDocumentTemplatesOverride: integrations.documentTemplatesOverride,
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

      const hpCfg =
        db.homepageConfig && typeof db.homepageConfig === 'object'
          ? (db.homepageConfig as Record<string, unknown>)
          : {};
      const liveCfg =
        hpCfg.liveSalesNotification && typeof hpCfg.liveSalesNotification === 'object'
          ? (hpCfg.liveSalesNotification as Record<string, unknown>)
          : {};
      const liveProofEnabled = liveCfg.enabled !== false;
      const liveSourceFilter =
        liveCfg.sourceFilter === 'all_active' ? 'all_active' : 'confirmed_only';
      const liveNameFormat =
        liveCfg.nameFormat === 'first_last_initial' ? 'first_last_initial' : 'first_name';

      const liveBookingProofs = liveProofEnabled
        ? [...allBookings]
            .filter((b) => {
              if (!b || typeof b !== 'object' || b.status === 'cancelled') return false;
              const isVerified = Boolean(
                b.blCode ||
                  Number(b.dpPaid) > 0 ||
                  b.status === 'confirmed' ||
                  b.status === 'completed' ||
                  b.status === 'reminder_sent'
              );
              return liveSourceFilter === 'all_active' || isVerified;
            })
            .sort((a, b) =>
              String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
            )
            .slice(0, 15)
            .map((b, idx) => {
              const parts = String(b.clientName || '').trim().split(/\s+/).filter(Boolean);
              const firstName = parts[0] ? parts[0].slice(0, 24) : 'Pelanggan';
              const lastPart = parts.length > 1 ? parts[parts.length - 1] : '';
              const lastInitialMatch = lastPart.match(/[a-zA-Z0-9]/);
              const lastInitial =
                liveNameFormat === 'first_last_initial' && lastInitialMatch
                  ? `${lastInitialMatch[0].toUpperCase()}.`
                  : undefined;
              const cartFirst =
                Array.isArray(b.cartItems) && b.cartItems[0] && typeof b.cartItems[0] === 'object'
                  ? (b.cartItems[0] as Record<string, unknown>)
                  : undefined;
              const packageId =
                String(
                  cartFirst?.packageId || b.decorPackageId || b.makeupPackageId || ''
                ).trim() || undefined;
              const isVerified = Boolean(
                b.blCode ||
                  Number(b.dpPaid) > 0 ||
                  b.status === 'confirmed' ||
                  b.status === 'completed' ||
                  b.status === 'reminder_sent'
              );
              return {
                id: `proof_${idx}_${String(b.createdAt || '').slice(0, 10)}`,
                firstName,
                ...(lastInitial ? { lastInitial } : {}),
                ...(packageId ? { packageId } : {}),
                serviceName: String(b.serviceName || 'Paket Layanan').trim(),
                createdAt: String(b.createdAt || ''),
                isVerified,
              };
            })
        : [];

      const publicBankAccounts = Array.isArray(db.cashAccounts)
        ? (db.cashAccounts as Array<Record<string, unknown>>)
            .filter(
              (a) =>
                (a.type === 'bank' || a.type === 'qris') &&
                a.isActive !== false &&
                a.showInCheckout !== false
            )
            .map((a) => ({
              id: a.id,
              name: a.name,
              type: a.type === 'qris' ? 'qris' : 'bank',
              accountNumber: a.accountNumber,
              accountHolder: a.accountHolder,
              openingBalance: 0,
              isActive: true,
              showInCheckout: true,
              qrisImageUrl: a.type === 'qris' ? a.qrisImageUrl : undefined,
            }))
        : [];

      return jsonResponse({
        roleScope: isClient ? 'client' : 'public',
        databaseConnected: true,
        tenant: tenantSummary,
        appVersion,
        globalDocumentTemplates,
        platformSeo,
        tenantDocumentTemplatesOverride: integrations.documentTemplatesOverride,
        data: {
          packages: db.packages,
          portfolio: db.portfolio,
          reviews: publicReviews,
          schedule: db.schedule,
          profile: db.profile,
          homepageConfig: db.homepageConfig,
          serviceCategories: db.serviceCategories,
          eventTypes: db.eventTypes,
          addons: Array.isArray(db.addons) ? db.addons : [],
          promotions: activePublicPromotions,
          cashAccounts: publicBankAccounts,
          bookings: clientBookings,
          bookedSlots,
          liveBookingProofs,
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
        // Always preserve soft-deleted expenses for immutable audit trail
        for (const prev of existingExpenses) {
          if (prev && prev.status === 'deleted' && prev.id) {
            const pid = String(prev.id);
            nextExpenses.push(prev);
            seenIds.add(pid);
          }
        }
        if (!isApprover) {
          for (const prev of existingExpenses) {
            if (
              prev &&
              (prev.status === 'approved' || prev.status === 'paid') &&
              prev.id &&
              !seenIds.has(String(prev.id))
            ) {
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
          // Once soft-deleted, keep immutable
          if (prev && prev.status === 'deleted') {
            nextExpenses.push(prev);
            seenIds.add(id);
            continue;
          }
          const rawStatus = String(e.status || 'pending');
          const validStatus =
            rawStatus === 'pending' ||
            rawStatus === 'approved' ||
            rawStatus === 'rejected' ||
            rawStatus === 'paid' ||
            rawStatus === 'deleted'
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

          const prevIsRefund = Boolean(prev?.isCancellationRefund);
          const refundMeta = prevIsRefund
            ? {
                isCancellationRefund: true,
                linkedBookingId: prev?.linkedBookingId ? String(prev.linkedBookingId) : undefined,
                linkedBookingCode: prev?.linkedBookingCode ? String(prev.linkedBookingCode) : undefined,
                refundMethod:
                  prev?.refundMethod === 'Tunai' ||
                  prev?.refundMethod === 'QRIS' ||
                  prev?.refundMethod === 'Transfer Bank'
                    ? prev.refundMethod
                    : undefined,
                bankReference: prev?.bankReference ? String(prev.bankReference) : undefined,
                refundTransactionId: prev?.refundTransactionId
                  ? String(prev.refundTransactionId)
                  : undefined,
                refundReceiptCode: prev?.refundReceiptCode
                  ? String(prev.refundReceiptCode)
                  : undefined,
                paidBy: prev?.paidBy ? String(prev.paidBy) : undefined,
                paidAt: prev?.paidAt ? String(prev.paidAt) : undefined,
              }
            : {};

          if (!isApprover) {
            const prevStatus =
              prev?.status === 'pending' ||
              prev?.status === 'rejected' ||
              prev?.status === 'approved' ||
              prev?.status === 'paid' ||
              prev?.status === 'deleted'
                ? prev.status
                : 'pending';
            const canAdminSoftDelete =
              !prevIsRefund &&
              Boolean(prev) &&
              (prevStatus === 'pending' || prevStatus === 'rejected') &&
              validStatus === 'deleted';
            if (canAdminSoftDelete && prev) {
              nextExpenses.push({
                ...prev,
                status: 'deleted',
                deletedBy: String(auth.user.name || 'Admin').slice(0, 120),
                deletedAt: new Date().toISOString(),
                deletedReason: e.deletedReason
                  ? String(e.deletedReason).trim().slice(0, 500)
                  : undefined,
              });
            } else {
              nextExpenses.push({
                id,
                expenseCode: String(prev?.expenseCode || e.expenseCode || '').trim().slice(0, 40),
                date: String(e.date || '').trim().slice(0, 20),
                expenseType: String(e.expenseType || 'Lainnya').trim().slice(0, 100),
                title: String(e.title || '').trim().slice(0, 200),
                description: e.description ? String(e.description).trim().slice(0, 1000) : undefined,
                amount: prevIsRefund ? Number(prev?.amount || safeAmount) : safeAmount,
                cashAccountId: e.cashAccountId
                  ? String(e.cashAccountId).trim().slice(0, 80)
                  : undefined,
                accountName: e.accountName ? String(e.accountName).trim().slice(0, 120) : undefined,
                status: prev ? prevStatus : 'pending',
                receiptUrl: prevIsRefund ? (prev?.receiptUrl ? String(prev.receiptUrl) : undefined) : receiptUrl,
                submittedBy: String(prev?.submittedBy || auth.user.name || 'Admin').slice(0, 120),
                submittedByRole: String(prev?.submittedByRole || auth.user.role || 'Admin').slice(0, 40),
                approvedBy: prevIsRefund && prev?.approvedBy ? String(prev.approvedBy).slice(0, 120) : undefined,
                approvedAt: prevIsRefund && prev?.approvedAt ? String(prev.approvedAt).slice(0, 40) : undefined,
                ...refundMeta,
                createdAt,
              });
            }
          } else if (!prevIsRefund && validStatus === 'deleted' && prev) {
            const wasPaid = prev.status === 'paid';
            nextExpenses.push({
              ...prev,
              status: 'deleted',
              deletedBy: String(auth.user.name || 'Owner').slice(0, 120),
              deletedAt: new Date().toISOString(),
              deletedReason: e.deletedReason
                ? String(e.deletedReason).trim().slice(0, 500)
                : undefined,
              ...(wasPaid
                ? {
                    cashTransactionId: String(
                      prev.cashTransactionId || buildLinkedExpenseTxId(id)
                    ),
                    reversalTransactionId: buildReversalExpenseTxId(id),
                  }
                : {}),
            });
          } else {
            const resolvedStatus =
              prevIsRefund && validStatus === 'deleted'
                ? String(prev?.status || 'approved')
                : prevIsRefund && validStatus === 'paid' && !prev?.refundTransactionId
                  ? prev?.status === 'rejected'
                    ? 'rejected'
                    : 'approved'
                  : prevIsRefund && prev?.status === 'paid' && validStatus !== 'paid'
                    ? 'paid'
                    : validStatus === 'deleted'
                      ? 'pending'
                      : validStatus;
            const wasApproved = prev?.status === 'approved' || prev?.status === 'paid';
            const isNowApproved = resolvedStatus === 'approved' || resolvedStatus === 'paid';
            nextExpenses.push({
              id,
              expenseCode: String(
                (prevIsRefund ? prev?.expenseCode : e.expenseCode || prev?.expenseCode) || ''
              )
                .trim()
                .slice(0, 40),
              date: String(e.date || '').trim().slice(0, 20),
              expenseType: String(e.expenseType || 'Lainnya').trim().slice(0, 100),
              title: String(e.title || '').trim().slice(0, 200),
              description: e.description ? String(e.description).trim().slice(0, 1000) : undefined,
              amount: prevIsRefund && prev?.status === 'paid' ? Number(prev?.amount || safeAmount) : safeAmount,
              cashAccountId: e.cashAccountId
                ? String(e.cashAccountId).trim().slice(0, 80)
                : undefined,
              accountName: e.accountName ? String(e.accountName).trim().slice(0, 120) : undefined,
              status: resolvedStatus,
              receiptUrl:
                prevIsRefund && prev?.status === 'paid'
                  ? sanitizeEdgeDisplayUrl(prev?.receiptUrl, { allowPdfDataUrl: true }) || receiptUrl
                  : receiptUrl,
              submittedBy: String(
                prev?.submittedBy || e.submittedBy || auth.user.name || 'Owner'
              ).slice(0, 120),
              submittedByRole: String(
                prev?.submittedByRole || e.submittedByRole || auth.user.role || 'Owner'
              ).slice(0, 40),
              approvedBy: isNowApproved
                ? String((wasApproved ? prev?.approvedBy : undefined) || auth.user.name || 'Owner').slice(0, 120)
                : resolvedStatus === 'rejected'
                  ? String(auth.user.name || 'Owner').slice(0, 120)
                  : undefined,
              approvedAt: isNowApproved
                ? String((wasApproved ? prev?.approvedAt : undefined) || new Date().toISOString()).slice(0, 40)
                : resolvedStatus === 'rejected'
                  ? new Date().toISOString()
                  : undefined,
              ...(!prevIsRefund && resolvedStatus === 'paid'
                ? {
                    paidBy: String(
                      (prev?.status === 'paid' ? prev?.paidBy : undefined) ||
                        e.paidBy ||
                        auth.user.name ||
                        'Owner'
                    ).slice(0, 120),
                    paidAt: String(
                      (prev?.status === 'paid' ? prev?.paidAt : undefined) ||
                        e.paidAt ||
                        new Date().toISOString()
                    ).slice(0, 40),
                    cashTransactionId: buildLinkedExpenseTxId(id),
                  }
                : {}),
              ...refundMeta,
              createdAt,
            });
          }
          seenIds.add(id);
        }
        body.expenses = nextExpenses;

        const counts = await pushPayloadToSupabase(sb.url, sb.serviceKey, body, tid);
        let syncedExpenseTxs: Array<Record<string, unknown>> = [];
        let deletedExpenseTxIds: string[] = [];
        if (isApprover) {
          const syncResult = await syncEdgePaidExpensesToLedger(
            sb.url,
            sb.serviceKey,
            tid,
            nextExpenses,
            existingExpenses
          );
          syncedExpenseTxs = syncResult.syncedExpenseTxs;
          deletedExpenseTxIds = syncResult.deletedExpenseTxIds;
        }
        return jsonResponse({
          ok: true,
          updatedAt: new Date().toISOString(),
          counts,
          syncedExpenseTxs,
          deletedExpenseTxIds,
        });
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
          addons: [],
          expenses: [],
        },
        tid
      );
      return jsonResponse({ ok: true, message: 'Seluruh data tabel Supabase berhasil dikosongkan.' });
    }

    const resetAuditMatch = subPath.match(/^super-admin\/tenants\/([^/]+)\/reset-audit$/);
    if (resetAuditMatch && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat mengakses fitur ini.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database Supabase belum terhubung.' }, 503);
      const targetTid = sanitizeTenantId(decodeURIComponent(resetAuditMatch[1] || 'default'));
      const [snapshot, configRows] = await Promise.all([
        pullAllFromSupabase(sb.url, sb.serviceKey, targetTid),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(targetTid)}&select=integration_config`
        ).catch(() => []),
      ]);
      const cashAccounts = (snapshot.cashAccounts || []) as Array<Record<string, unknown>>;
      const paymentTransactions = (snapshot.paymentTransactions || []) as Array<Record<string, unknown>>;
      const openingBalanceTotal = cashAccounts.reduce(
        (sum, a) => sum + (Number.isFinite(Number(a.openingBalance)) ? Number(a.openingBalance) : 0),
        0
      );
      const netTx = paymentTransactions.reduce((sum, tx) => {
        if (tx.verificationStatus === 'rejected') return sum;
        const amt = Number.isFinite(Number(tx.amount)) ? Number(tx.amount) : 0;
        return sum + (tx.direction === 'out' ? -amt : amt);
      }, 0);
      const cfg =
        configRows[0]?.integration_config && typeof configRows[0].integration_config === 'object'
          ? (configRows[0].integration_config as Record<string, unknown>)
          : {};
      const meta =
        cfg.catalogMeta && typeof cfg.catalogMeta === 'object'
          ? (cfg.catalogMeta as Record<string, unknown>)
          : {};
      const promotions = (snapshot.promotions || []) as Array<Record<string, unknown>>;
      return jsonResponse({
        ok: true,
        summary: {
          bookings: (snapshot.bookings || []).length,
          paymentTransactions: paymentTransactions.length,
          expenses: (snapshot.expenses || []).length,
          reviews: (snapshot.reviews || []).length,
          scheduleBlocks: (snapshot.schedule || []).length,
          promotionsWithUsage: promotions.filter((p) => (Number(p.usageCount) || 0) > 0).length,
          cashAccounts: cashAccounts.length,
          totalBalance: Math.round(openingBalanceTotal + netTx),
          openingBalanceTotal: Math.round(openingBalanceTotal),
        },
        logs: Array.isArray(meta.resetAuditLogs) ? meta.resetAuditLogs : [],
      });
    }

    const resetTxMatch = subPath.match(/^super-admin\/tenants\/([^/]+)\/reset-transactions$/);
    if (resetTxMatch && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (auth.user.role !== 'Super Admin') {
        return jsonResponse({ error: 'Hanya Super Admin yang dapat melakukan reset transaksi.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database Supabase belum terhubung.' }, 503);
      const targetTid = sanitizeTenantId(decodeURIComponent(resetTxMatch[1] || 'default'));
      const body = await parseJsonBody(request);
      const mode = body.mode === 'selected' ? 'selected' : 'bulk';
      const reason = String(body.reason || '').trim().slice(0, 500);
      if (!reason) {
        return jsonResponse({ error: 'Alasan reset wajib diisi untuk jejak audit.' }, 400);
      }

      const [snapshot, configRows, tenantRows] = await Promise.all([
        pullAllFromSupabase(sb.url, sb.serviceKey, targetTid),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(targetTid)}&select=*`
        ).catch(() => []),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_tenants',
          `id=eq.${encodeURIComponent(targetTid)}&select=id,name`
        ).catch(() => []),
      ]);

      const calcBal = (
        accs: Array<Record<string, unknown>>,
        txs: Array<Record<string, unknown>>
      ) => {
        const opening = accs.reduce(
          (sum, a) => sum + (Number.isFinite(Number(a.openingBalance)) ? Number(a.openingBalance) : 0),
          0
        );
        const net = txs.reduce((sum, tx) => {
          if (tx.verificationStatus === 'rejected') return sum;
          const amt = Number.isFinite(Number(tx.amount)) ? Number(tx.amount) : 0;
          return sum + (tx.direction === 'out' ? -amt : amt);
        }, 0);
        return Math.round(opening + net);
      };

      const bookings = (snapshot.bookings || []) as Array<Record<string, unknown>>;
      const paymentTransactions = (snapshot.paymentTransactions || []) as Array<Record<string, unknown>>;
      const expenses = (snapshot.expenses || []) as Array<Record<string, unknown>>;
      const reviews = (snapshot.reviews || []) as Array<Record<string, unknown>>;
      const schedule = (snapshot.schedule || []) as Array<Record<string, unknown>>;
      const promotions = (snapshot.promotions || []) as Array<Record<string, unknown>>;
      const cashAccounts = (snapshot.cashAccounts || []) as Array<Record<string, unknown>>;

      const balanceBefore = calcBal(cashAccounts, paymentTransactions);

      const removedBookingIds = new Set<string>();
      const removedExpenseIds = new Set<string>();
      const removedTxIds = new Set<string>();

      if (mode === 'bulk') {
        if (body.resetBookings) for (const b of bookings) if (b.id) removedBookingIds.add(String(b.id));
        if (body.resetExpenses) for (const e of expenses) if (e.id) removedExpenseIds.add(String(e.id));
        if (body.resetPayments) {
          for (const tx of paymentTransactions) if (tx.id) removedTxIds.add(String(tx.id));
        }
      } else {
        for (const id of Array.isArray(body.bookingIds) ? body.bookingIds : []) {
          const clean = String(id || '').trim();
          if (clean && bookings.some((b) => String(b.id) === clean)) removedBookingIds.add(clean);
        }
        for (const id of Array.isArray(body.expenseIds) ? body.expenseIds : []) {
          const clean = String(id || '').trim();
          if (clean && expenses.some((e) => String(e.id) === clean)) removedExpenseIds.add(clean);
        }
        for (const id of Array.isArray(body.paymentTransactionIds) ? body.paymentTransactionIds : []) {
          const clean = String(id || '').trim();
          if (clean && paymentTransactions.some((t) => String(t.id) === clean)) removedTxIds.add(clean);
        }
      }

      if (removedBookingIds.size > 0) {
        for (const tx of paymentTransactions) {
          if (tx.id && tx.bookingId && removedBookingIds.has(String(tx.bookingId))) {
            removedTxIds.add(String(tx.id));
          }
        }
        for (const e of expenses) {
          if (e.id && e.linkedBookingId && removedBookingIds.has(String(e.linkedBookingId))) {
            removedExpenseIds.add(String(e.id));
          }
        }
      }
      if (removedExpenseIds.size > 0) {
        for (const e of expenses) {
          if (!e.id || !removedExpenseIds.has(String(e.id))) continue;
          const eid = String(e.id);
          if (e.cashTransactionId) removedTxIds.add(String(e.cashTransactionId));
          if (e.reversalTransactionId) removedTxIds.add(String(e.reversalTransactionId));
          if (e.refundTransactionId) removedTxIds.add(String(e.refundTransactionId));
          removedTxIds.add(`tx_exp_${eid}`);
          removedTxIds.add(`tx_exp_rev_${eid}`);
        }
      }

      const affectedBookingIdsByRemovedTx = new Set<string>();
      for (const tx of paymentTransactions) {
        if (tx.id && removedTxIds.has(String(tx.id)) && tx.bookingId) {
          const bid = String(tx.bookingId);
          if (!removedBookingIds.has(bid)) affectedBookingIdsByRemovedTx.add(bid);
        }
      }

      const nextPayments = paymentTransactions.filter((t) => !(t.id && removedTxIds.has(String(t.id))));
      const nextExpenses = expenses.filter((e) => !(e.id && removedExpenseIds.has(String(e.id))));
      const nextBookings = bookings
        .filter((b) => !(b.id && removedBookingIds.has(String(b.id))))
        .map((b) => {
          const bid = String(b.id || '');
          if (!affectedBookingIdsByRemovedTx.has(bid)) return b;
          const remainingVerifiedIn = nextPayments
            .filter(
              (tx) =>
                String(tx.bookingId || '') === bid &&
                tx.direction === 'in' &&
                tx.verificationStatus !== 'rejected' &&
                tx.verificationStatus !== 'pending'
            )
            .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
          return { ...b, dpPaid: Math.max(0, Math.round(remainingVerifiedIn)) };
        });

      let promoUsageReset = 0;
      let nextPromotions = promotions;
      if (mode === 'bulk' && body.resetPromoUsage) {
        nextPromotions = promotions.map((p) => {
          if ((Number(p.usageCount) || 0) > 0) promoUsageReset += 1;
          return { ...p, usageCount: 0 };
        });
      } else if (removedBookingIds.size > 0 && promotions.length > 0) {
        const removedBookingsArr = bookings.filter((b) => b.id && removedBookingIds.has(String(b.id)));
        nextPromotions = promotions.map((p) => {
          const pid = String(p.id || '').trim();
          const pcode = String(p.code || '').trim().toUpperCase();
          let dec = 0;
          for (const b of removedBookingsArr) {
            const bpId = String(b.promoId || b.appliedPromoId || '').trim();
            const bpCode = String(b.promoCode || '').trim().toUpperCase();
            if ((pid && bpId === pid) || (pcode && bpCode === pcode)) dec += 1;
          }
          if (dec > 0) {
            const cur = Number(p.usageCount) || 0;
            const nv = Math.max(0, cur - dec);
            if (nv !== cur) promoUsageReset += 1;
            return { ...p, usageCount: nv };
          }
          return p;
        });
      }

      const nextReviews = mode === 'bulk' && body.resetReviews ? [] : reviews;
      const nextSchedule = mode === 'bulk' && body.resetSchedule ? [] : schedule;
      let cashAccountsResetToZero = 0;
      const nextCashAccounts = body.resetOpeningBalances
        ? cashAccounts.map((a) => {
            if ((Number(a.openingBalance) || 0) !== 0) cashAccountsResetToZero += 1;
            return { ...a, openingBalance: 0 };
          })
        : cashAccounts;

      const balanceAfter = calcBal(nextCashAccounts, nextPayments);

      const removedBookingsCount = bookings.length - nextBookings.length;
      const removedPaymentsCount = paymentTransactions.length - nextPayments.length;
      const removedExpensesCount = expenses.length - nextExpenses.length;
      const removedReviewsCount = reviews.length - nextReviews.length;
      const removedScheduleCount = schedule.length - nextSchedule.length;

      const scopeParts: string[] = [];
      if (mode === 'bulk') {
        if (body.resetBookings) scopeParts.push('Pesanan/Booking');
        if (body.resetPayments) scopeParts.push('Pembayaran & Kas');
        if (body.resetExpenses) scopeParts.push('Pengeluaran');
        if (body.resetPromoUsage) scopeParts.push('Kuota Promo');
        if (body.resetReviews) scopeParts.push('Ulasan');
        if (body.resetSchedule) scopeParts.push('Jadwal Blokir');
        if (body.resetOpeningBalances) scopeParts.push('Saldo Awal → Rp 0');
      } else {
        if (Array.isArray(body.bookingIds) && body.bookingIds.length > 0) scopeParts.push('Pilihan Pesanan/Booking');
        if (Array.isArray(body.paymentTransactionIds) && body.paymentTransactionIds.length > 0) scopeParts.push('Pilihan Pembayaran/Kas');
        if (Array.isArray(body.expenseIds) && body.expenseIds.length > 0) scopeParts.push('Pilihan Pengeluaran');
        if (body.resetOpeningBalances) scopeParts.push('Saldo Awal → Rp 0');
      }

      const auditEntry = {
        id: `rst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        tenantId: targetTid,
        tenantName: String(tenantRows[0]?.name || targetTid),
        resetType: mode,
        scopeLabel: scopeParts.length > 0 ? scopeParts.join(', ') : 'Reset Data Transaksi',
        reason,
        performedBy: String(auth.user.name || auth.user.email || 'Super Admin').slice(0, 120),
        performedByRole: 'Super Admin',
        label: 'Reset by Super Admin',
        createdAt: new Date().toISOString(),
        counts: {
          bookings: removedBookingsCount,
          paymentTransactions: removedPaymentsCount,
          expenses: removedExpensesCount,
          reviews: removedReviewsCount,
          scheduleBlocks: removedScheduleCount,
          promoUsageReset,
          cashAccountsResetToZero,
        },
        removedCodes: {
          bookings: bookings
            .filter((b) => b.id && removedBookingIds.has(String(b.id)))
            .map((b) => String(b.soCode || b.blCode || b.inCode || b.bookingCode || b.id || '').trim())
            .filter(Boolean)
            .slice(0, 60),
          payments: paymentTransactions
            .filter((t) => t.id && removedTxIds.has(String(t.id)))
            .map((t) => String(t.receiptCode || t.id || '').trim())
            .filter(Boolean)
            .slice(0, 60),
          expenses: expenses
            .filter((e) => e.id && removedExpenseIds.has(String(e.id)))
            .map((e) => String(e.expenseCode || e.id || '').trim())
            .filter(Boolean)
            .slice(0, 60),
        },
        balanceBefore,
        balanceAfter,
        resetOpeningBalances: Boolean(body.resetOpeningBalances),
      };

      if (removedBookingsCount > 0 || affectedBookingIdsByRemovedTx.size > 0) {
        await syncSupabaseTable(
          sb.url,
          sb.serviceKey,
          'mua_bookings',
          nextBookings.map((b) => mapBookingToRow(b, targetTid)),
          'id',
          targetTid
        );
      }
      if (removedPaymentsCount > 0) {
        await syncSupabaseTable(
          sb.url,
          sb.serviceKey,
          'mua_payment_transactions',
          nextPayments.map((t) => mapTxToRow(t, targetTid)),
          'id',
          targetTid
        );
      }
      if (removedReviewsCount > 0) {
        await syncSupabaseTable(
          sb.url,
          sb.serviceKey,
          'mua_reviews',
          nextReviews.map((r) => mapReviewToRow(r, targetTid)),
          'id',
          targetTid
        );
      }
      if (removedScheduleCount > 0) {
        await syncSupabaseTable(
          sb.url,
          sb.serviceKey,
          'mua_schedule_blocks',
          nextSchedule.map((s) => mapScheduleToRow(s, targetTid)),
          'tenant_id,date',
          targetTid,
          'date'
        );
      }
      if (body.resetOpeningBalances && cashAccountsResetToZero > 0) {
        await syncSupabaseTable(
          sb.url,
          sb.serviceKey,
          'mua_cash_accounts',
          nextCashAccounts.map((a) => mapCashAccountToRow(a, targetTid)),
          'id',
          targetTid
        );
      }

      const configRow = configRows[0] || {};
      const existingCfg =
        configRow.integration_config && typeof configRow.integration_config === 'object'
          ? (configRow.integration_config as Record<string, unknown>)
          : {};
      const existingMeta =
        existingCfg.catalogMeta && typeof existingCfg.catalogMeta === 'object'
          ? (existingCfg.catalogMeta as Record<string, unknown>)
          : {};
      const prevLogs = Array.isArray(existingMeta.resetAuditLogs) ? existingMeta.resetAuditLogs : [];

      await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
        {
          id: targetTid,
          tenant_id: targetTid,
          profile: configRow.profile && typeof configRow.profile === 'object' ? configRow.profile : {},
          homepage_config:
            configRow.homepage_config && typeof configRow.homepage_config === 'object'
              ? configRow.homepage_config
              : {},
          integration_config: {
            ...existingCfg,
            catalogMeta: {
              ...existingMeta,
              expenses: nextExpenses,
              promotions: nextPromotions,
              resetAuditLogs: [auditEntry, ...prevLogs].slice(0, 200),
            },
          },
          updated_at: new Date().toISOString(),
        },
      ]);

      return jsonResponse({
        ok: true,
        auditEntry,
        balanceBefore,
        balanceAfter,
        remainingCounts: {
          bookings: nextBookings.length,
          paymentTransactions: nextPayments.length,
          expenses: nextExpenses.length,
          reviews: nextReviews.length,
          scheduleBlocks: nextSchedule.length,
        },
      });
    }

    if (subPath === 'public/bookings' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database server belum dikonfigurasi.' }, 503);
      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse(
          { error: 'Layanan pemesanan untuk bisnis ini sedang dinonaktifkan sementara.' },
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
            .map((item) => {
              const rawAddons = Array.isArray(item.addons)
                ? (item.addons as Array<Record<string, unknown>>)
                    .slice(0, 30)
                    .map((a) => ({
                      id: String(a.id || '').trim().slice(0, 80),
                      name: String(a.name || '').trim().slice(0, 120),
                      price: Math.max(0, Number(a.price) || 0),
                    }))
                    .filter((a) => a.name)
                : undefined;
              return {
                packageId: String(item.packageId || '').slice(0, 80),
                name: String(item.name || '').trim().slice(0, 160),
                division: String(item.division || 'general').trim().slice(0, 60),
                unitPrice: Math.max(0, Number(item.unitPrice) || 0),
                quantity: Math.max(1, Math.min(99, Number(item.quantity) || 1)),
                subtotal: Math.max(0, Number(item.subtotal) || 0),
                ...(rawAddons && rawAddons.length > 0 ? { addons: rawAddons } : {}),
              };
            })
        : undefined;

      const validPaymentPlan =
        booking.paymentPlan === 'full' || booking.paymentPlan === 'dp'
          ? booking.paymentPlan
          : 'dp';

      const validPaymentMethod =
        booking.paymentMethod === 'transfer_bank' ||
        booking.paymentMethod === 'virtual_account' ||
        booking.paymentMethod === 'qris' ||
        booking.paymentMethod === 'transfer' ||
        booking.paymentMethod === 'cash'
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
        skinNotes: booking.skinNotes ? String(booking.skinNotes).trim().slice(0, 500) : undefined,
        lookReferenceUrl: sanitizeEdgeDisplayUrl(booking.lookReferenceUrl),
        paymentReceiptUrl: sanitizeEdgeDisplayUrl(booking.paymentReceiptUrl, {
          allowPdfDataUrl: false,
        }),
        paymentReceiptDate: sanitizeEdgeDisplayUrl(booking.paymentReceiptUrl, {
          allowPdfDataUrl: false,
        })
          ? new Date().toISOString()
          : undefined,
        termsAccepted: Boolean(booking.termsAccepted),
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

      const targetEventDate = String(sanitizedBooking.eventDate || '').trim();
      const [integrations, configRows, packageRows, scheduleRows, dateBookingRows, fonnteResolved] =
        await Promise.all([
          readIntegrationConfig(env, tid),
          sbSelect(
            sb.url,
            sb.serviceKey,
            'mua_atelier_config',
            `id=eq.${encodeURIComponent(tid)}&select=*`
          ).catch(() => []),
          sbSelect(
            sb.url,
            sb.serviceKey,
            'mua_packages',
            `tenant_id=eq.${encodeURIComponent(tid)}&select=id,price`
          ).catch(() => []),
          sbSelect(
            sb.url,
            sb.serviceKey,
            'mua_schedule_blocks',
            `tenant_id=eq.${encodeURIComponent(tid)}&date=eq.${encodeURIComponent(targetEventDate)}&select=date,reason,is_full_day_blocked`
          ).catch(() => []),
          sbSelect(
            sb.url,
            sb.serviceKey,
            'mua_bookings',
            `tenant_id=eq.${encodeURIComponent(tid)}&event_date=eq.${encodeURIComponent(targetEventDate)}&select=id,status`
          ).catch(() => []),
          resolveEffectiveFonnteToken(env, tid),
        ]);

      const blockedDateRow = scheduleRows.find(
        (s) => String(s.date || '') === targetEventDate && s.is_full_day_blocked !== false
      );
      if (blockedDateRow) {
        const blockReason = blockedDateRow.reason
          ? ` (${String(blockedDateRow.reason).trim()})`
          : '';
        return jsonResponse(
          {
            error: `Tanggal ${targetEventDate} tidak tersedia karena ditutup oleh studio${blockReason}. Silakan pilih tanggal lain.`,
          },
          409
        );
      }

      const activeDateSlots = dateBookingRows.filter(
        (b) => String(b.status || '').toLowerCase() !== 'cancelled'
      );
      if (activeDateSlots.length >= 2) {
        return jsonResponse(
          {
            error: `Kuota jadwal pada tanggal ${targetEventDate} sudah penuh (maks. 2 sesi). Silakan pilih tanggal lain.`,
          },
          409
        );
      }

      // Server-side catalog price floor so clients cannot spoof package prices to Rp 0
      const packagePriceMap = new Map<string, number>();
      for (const pkg of packageRows) {
        const pkgId = String(pkg.id || '').trim();
        const pkgPrice = Number(pkg.price);
        if (pkgId && Number.isFinite(pkgPrice) && pkgPrice > 0) {
          packagePriceMap.set(pkgId, Math.round(pkgPrice));
        }
      }

      if (Array.isArray(sanitizedBooking.cartItems) && sanitizedBooking.cartItems.length > 0) {
        const validatedItems = (sanitizedBooking.cartItems as Array<Record<string, unknown>>).map(
          (item) => {
            const pkgId = String(item.packageId || '').trim();
            const catalogPrice = packagePriceMap.get(pkgId);
            const qty = Math.max(1, Math.min(99, Number(item.quantity) || 1));
            const addonsSum = Array.isArray(item.addons)
              ? (item.addons as Array<Record<string, unknown>>).reduce(
                  (s, a) => s + Math.max(0, Number(a.price) || 0),
                  0
                )
              : 0;
            const unitFloor = (catalogPrice !== undefined ? catalogPrice : 0) + addonsSum;
            const unitPrice = Math.max(unitFloor, Math.round(Number(item.unitPrice) || 0));
            return {
              ...item,
              unitPrice,
              quantity: qty,
              subtotal: Math.max(Math.round(Number(item.subtotal) || 0), unitPrice * qty),
            };
          }
        );
        sanitizedBooking.cartItems = validatedItems;
        const validatedCartSum = validatedItems.reduce(
          (sum, it) => sum + (Number(it.subtotal) || 0),
          0
        );
        sanitizedBooking.subtotalPrice = Math.max(
          Number(sanitizedBooking.subtotalPrice) || 0,
          validatedCartSum
        );
      } else if (sanitizedBooking.serviceId) {
        const basePkgPrice = packagePriceMap.get(String(sanitizedBooking.serviceId).trim());
        if (basePkgPrice !== undefined) {
          sanitizedBooking.subtotalPrice = Math.max(
            Number(sanitizedBooking.subtotalPrice) || 0,
            basePkgPrice
          );
        }
      }

      const configRow = configRows[0] || {};
      const integrationCfg =
        configRow.integration_config && typeof configRow.integration_config === 'object'
          ? (configRow.integration_config as Record<string, unknown>)
          : {};
      const catalogMeta =
        integrationCfg.catalogMeta && typeof integrationCfg.catalogMeta === 'object'
          ? (integrationCfg.catalogMeta as Record<string, unknown>)
          : {};

      const effectiveSubtotal = Math.max(
        Number(sanitizedBooking.subtotalPrice) || 0,
        Number(sanitizedBooking.totalPrice) || 0
      );

      // Server-side promo validation: only accept active, unexpired, within-quota promos
      let validatedPromoId: string | undefined;
      let validatedPromoCode: string | undefined;
      let validatedDiscount = 0;
      const requestedPromoId = String(sanitizedBooking.promoId || '').trim();
      const requestedPromoCode = String(sanitizedBooking.promoCode || '').trim().toUpperCase();
      const tenantProfileForTz =
        configRow.profile && typeof configRow.profile === 'object'
          ? (configRow.profile as Record<string, unknown>)
          : null;
      const todayIso = getEdgeTodayIso(tenantProfileForTz);

      if ((requestedPromoId || requestedPromoCode) && Array.isArray(catalogMeta.promotions)) {
        const matchedPromo = (catalogMeta.promotions as Array<Record<string, unknown>>).find((p) => {
          if (!p || typeof p !== 'object' || p.isActive === false) return false;
          const idMatch = requestedPromoId && String(p.id || '') === requestedPromoId;
          const codeMatch =
            requestedPromoCode &&
            p.code &&
            String(p.code).trim().toUpperCase() === requestedPromoCode;
          return Boolean(idMatch || codeMatch);
        });

        if (matchedPromo) {
          const validFrom = String(matchedPromo.validFrom || '').trim();
          const validUntil = String(matchedPromo.validUntil || '').trim();
          const usageLimit = Number(matchedPromo.usageLimit) || 0;
          const usageCount = Number(matchedPromo.usageCount) || 0;
          const minSpend = Number(matchedPromo.minSpend) || 0;
          const withinDates =
            (!validFrom || todayIso >= validFrom) && (!validUntil || todayIso <= validUntil);
          const withinQuota = usageLimit <= 0 || usageCount < usageLimit;
          const meetsMinSpend = minSpend <= 0 || effectiveSubtotal >= minSpend;

          if (withinDates && withinQuota && meetsMinSpend) {
            const discountValue = Math.max(0, Number(matchedPromo.discountValue) || 0);
            const maxDiscount = Number(matchedPromo.maxDiscount) || 0;
            let computedMaxDiscount =
              matchedPromo.discountType === 'percentage'
                ? Math.round((effectiveSubtotal * Math.min(100, discountValue)) / 100)
                : Math.round(discountValue);
            if (maxDiscount > 0) {
              computedMaxDiscount = Math.min(computedMaxDiscount, Math.round(maxDiscount));
            }
            computedMaxDiscount = Math.min(computedMaxDiscount, effectiveSubtotal);
            const requestedDiscount = Math.max(0, Math.round(Number(sanitizedBooking.discount) || 0));
            validatedDiscount =
              requestedDiscount > 0
                ? Math.min(requestedDiscount, computedMaxDiscount)
                : computedMaxDiscount;
            validatedPromoId = String(matchedPromo.id || '').trim() || undefined;
            validatedPromoCode = matchedPromo.code
              ? String(matchedPromo.code).trim().toUpperCase()
              : undefined;
          }
        }
      }

      sanitizedBooking.promoId = validatedPromoId;
      sanitizedBooking.promoCode = validatedPromoCode;
      sanitizedBooking.discount = validatedDiscount;
      if (effectiveSubtotal > 0) {
        const minAllowedTotal = Math.max(0, effectiveSubtotal - validatedDiscount);
        sanitizedBooking.totalPrice = Math.max(
          Math.round(Number(sanitizedBooking.totalPrice) || 0),
          minAllowedTotal
        );
      }

      await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(sanitizedBooking, tid)]);

      if (validatedPromoId && Array.isArray(catalogMeta.promotions)) {
        const nextPromotions = (catalogMeta.promotions as Array<Record<string, unknown>>).map(
          (p) =>
            p.id === validatedPromoId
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
        return jsonResponse({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' }, 403);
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
        .filter(
          (a) =>
            (a.type === 'bank' || a.type === 'qris') &&
            a.isActive !== false &&
            a.showInCheckout !== false
        )
        .map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type === 'qris' ? 'qris' : 'bank',
          accountNumber: a.accountNumber,
          accountHolder: a.accountHolder,
          openingBalance: 0,
          isActive: true,
          showInCheckout: true,
          qrisImageUrl: a.type === 'qris' ? a.qrisImageUrl : undefined,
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

      const contentType = String(body.contentType || '').split(';')[0].trim().toLowerCase();
      const ext = getAllowedPublicMimeExtension(contentType);
      if (!ext) {
        return jsonResponse(
          { error: 'Format gambar tidak didukung atau gagal diproses.' },
          400
        );
      }

      const rawBase64 = String(body.base64Data || '');
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!cleanBase64) return jsonResponse({ error: 'File gambar bukti transfer kosong.' }, 400);

      const bytes = base64ToUint8Array(cleanBase64);
      if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
        return jsonResponse(
          { error: 'Ukuran file bukti transfer melebihi batas maksimum 2 MB.' },
          400
        );
      }
      if (!isValidImageBinary(bytes, contentType)) {
        return jsonResponse(
          { error: 'File yang dikirim bukan gambar yang valid.' },
          400
        );
      }

      const domainTenant = await resolveDomainTenantEdge(request, env, url);
      if (domainTenant.status === 'suspended') {
        return jsonResponse({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' }, 403);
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
          httpMetadata: { contentType },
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
                'Layanan penyimpanan media belum tersedia saat ini.',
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
          contentType,
          bodyBytes: bytes,
        });
        if (!uploadRes.ok) {
          return jsonResponse(
            { error: 'Gagal mengunggah bukti transfer. Silakan coba lagi.' },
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
          format: ext === 'jpg' ? 'jpeg' : ext,
          contentType,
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
        return jsonResponse({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' }, 403);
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
      const [bookingRows, cashRows, txRows, configRows, packageRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(tid)}&select=profile`
        ).catch(() => []),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_packages',
          `tenant_id=eq.${encodeURIComponent(tid)}&select=id,name,down_payment_min`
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
      if (String(matched.status || '') === 'cancelled') {
        return jsonResponse(
          { error: 'Pesanan ini sudah dibatalkan sehingga tidak dapat menerima bukti pembayaran.' },
          400
        );
      }

      const accounts = cashRows.map(mapRowToCashAccount);
      const requestedAccId = String(body.accountId || '').trim();
      const matchedAccount =
        accounts.find((a) => a.id === requestedAccId) ||
        accounts.find((a) => a.type === 'bank' && a.isActive !== false) ||
        accounts[0];

      const existingTxs = txRows.map(mapRowToTx);
      const verifiedPaidFromTxs = existingTxs
        .filter(
          (t) =>
            t.direction === 'in' &&
            String(t.bookingId || '') === String(matched.id) &&
            (!t.verificationStatus || t.verificationStatus === 'verified')
        )
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      const profileValForDp =
        configRows[0]?.profile && typeof configRows[0].profile === 'object'
          ? (configRows[0].profile as Record<string, unknown>)
          : {};
      const dpPercentage = Math.min(100, Math.max(1, Number(profileValForDp.dpPercentage) || 30));

      const totalPrice = Math.max(0, Number(matched.totalPrice) || 0);
      const dpPaid = Math.max(Number(matched.dpPaid) || 0, verifiedPaidFromTxs);
      const remaining = Math.max(0, totalPrice - dpPaid);
      if (totalPrice > 0 && remaining <= 0) {
        return jsonResponse(
          { error: 'Pesanan ini sudah lunas dan tidak memerlukan pembayaran tambahan.' },
          400
        );
      }
      const rawAmount = Math.round(Number(body.amount) || 0);

      const cartItems = Array.isArray(matched.cartItems)
        ? (matched.cartItems as Array<Record<string, unknown>>)
        : [];
      const pkgIdCandidates = [
        cartItems[0]?.packageId,
        matched.decorPackageId,
        matched.serviceId,
      ]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      const serviceNameLower = String(matched.serviceName || '').trim().toLowerCase();
      const matchedPkg =
        packageRows.find((p) => pkgIdCandidates.includes(String(p.id || '').trim())) ||
        packageRows.find((p) => {
          const pName = String(p.name || '').trim().toLowerCase();
          return Boolean(pName) && serviceNameLower.includes(pName);
        });
      const specificMinDp =
        matchedPkg && Number(matchedPkg.down_payment_min) > 0
          ? Math.round(Number(matchedPkg.down_payment_min))
          : 0;

      if (dpPaid === 0 && remaining > 0) {
        const minDpRequired =
          specificMinDp > 0
            ? Math.min(remaining, specificMinDp)
            : Math.min(remaining, Math.round((totalPrice * dpPercentage) / 100));
        const dpPolicyLabel =
          specificMinDp > 0
            ? `Rp ${minDpRequired.toLocaleString('id-ID')}`
            : `${dpPercentage}% (Rp ${minDpRequired.toLocaleString('id-ID')})`;
        if (rawAmount > 0 && rawAmount < minDpRequired) {
          return jsonResponse(
            {
              error: `Nominal pembayaran pertama minimal DP ${dpPolicyLabel}.`,
            },
            400
          );
        }
        if (rawAmount <= 0) {
          return jsonResponse(
            {
              error: `Mohon isi nominal pembayaran pertama minimal DP ${dpPolicyLabel}.`,
            },
            400
          );
        }
      }

      if (remaining > 0 && rawAmount > remaining) {
        return jsonResponse(
          { error: `Nominal melebihi sisa tagihan (Rp ${remaining.toLocaleString('id-ID')}).` },
          400
        );
      }

      const amount = Math.max(
        1,
        Math.min(
          Math.max(remaining, totalPrice, 500000000),
          rawAmount > 0 ? rawAmount : remaining || totalPrice
        )
      );

      const methodRaw = String(body.method || 'Transfer Bank').trim();
      const payMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' =
        methodRaw === 'QRIS' ? 'QRIS' : methodRaw === 'Tunai' ? 'Tunai' : 'Transfer Bank';
      const categoryRaw = String(body.category || '').trim();
      const category: 'dp' | 'pelunasan' =
        categoryRaw === 'pelunasan' || (remaining > 0 && amount >= remaining) ? 'pelunasan' : 'dp';

      const senderName = String(body.senderName || '').trim().slice(0, 120) || undefined;
      const extraNotes = String(body.notes || '').trim().slice(0, 260);
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];
      const ym = todayStr.slice(0, 7).replace('-', '');
      const tCode = normalizeEdgeTenantCode(domainTenant.tenantCode) || '01';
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
          const atelierName = String(profileVal.atelierName || domainTenant.name || 'Bisnis');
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
        return jsonResponse({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' }, 403);
      }
      const tid = domainTenant.id;
      const body = await parseJsonBody(request);
      const requestedFolder = sanitizeFolder(body.folder);
      const folder = requestedFolder === 'receipts' ? 'receipts' : 'checkout';

      const contentType = String(body.contentType || '').split(';')[0].trim().toLowerCase();
      const ext = getAllowedPublicMimeExtension(contentType);
      if (!ext) {
        return jsonResponse(
          { error: 'Format gambar tidak didukung atau gagal diproses.' },
          400
        );
      }

      const rawBase64 = String(body.base64Data || '');
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!cleanBase64) return jsonResponse({ error: 'Konten gambar kosong.' }, 400);

      const bytes = base64ToUint8Array(cleanBase64);
      if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
        return jsonResponse(
          { error: 'Ukuran file gambar tidak valid atau melebihi batas maksimum 2 MB.' },
          400
        );
      }
      if (!isValidImageBinary(bytes, contentType)) {
        return jsonResponse(
          { error: 'File yang dikirim bukan gambar yang valid.' },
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
          httpMetadata: { contentType },
        });
        return jsonResponse(
          {
            ok: true,
            url: publicUrl,
            key: objectKey,
            format: ext === 'jpg' ? 'jpeg' : ext,
            contentType,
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
              'Layanan penyimpanan media belum tersedia saat ini.',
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
        contentType,
        bodyBytes: bytes,
      });

      if (!uploadRes.ok) {
        return jsonResponse(
          { error: 'Gagal mengunggah gambar. Silakan coba lagi.' },
          502
        );
      }

      return jsonResponse(
        {
          ok: true,
          url: publicUrl,
          key: objectKey,
          format: ext === 'jpg' ? 'jpeg' : ext,
          contentType,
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
        return jsonResponse({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' }, 403);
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

      const rawBookingCode = review.verifiedBookingCode
        ? String(review.verifiedBookingCode).trim().toUpperCase().slice(0, 60)
        : '';

      let verifiedCode: string | undefined;
      if (rawBookingCode) {
        const bookingRows = await sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_bookings',
          `tenant_id=eq.${encodeURIComponent(tid)}&select=status,booking_code,so_code,in_code,bl_code`
        ).catch(() => []);
        const matchedBooking = bookingRows.find((b) => {
          if (String(b.status || '').toLowerCase() === 'cancelled') return false;
          const codes = [b.so_code, b.booking_code, b.in_code, b.bl_code]
            .filter(Boolean)
            .map((c) => String(c).trim().toUpperCase());
          return codes.includes(rawBookingCode);
        });
        if (matchedBooking) {
          verifiedCode = rawBookingCode;
        }
      }

      const reviewRandHex = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
      const isPublished = Boolean(verifiedCode);
      const sanitizedReview: Record<string, unknown> = {
        id: `review-${Date.now()}-${reviewRandHex}`,
        clientName: String(review.clientName).trim().slice(0, 100),
        eventType: String(review.eventType || 'Layanan Rias').trim().slice(0, 80),
        rating: Math.min(5, Math.max(1, Number(review.rating || 5))),
        comment: String(review.comment).trim().slice(0, 1000),
        eventDate: review.eventDate ? String(review.eventDate).trim().slice(0, 20) : '',
        clientPhoto: sanitizeEdgeDisplayUrl(review.clientPhoto),
        ...(verifiedCode ? { verifiedBookingCode: verifiedCode } : {}),
        isPublished,
        createdAt: new Date().toISOString(),
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_reviews', [mapReviewToRow(sanitizedReview, tid)]);
      return jsonResponse(
        {
          ok: true,
          isPublished,
          requiresModeration: !isPublished,
          verified: Boolean(verifiedCode),
        },
        201
      );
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
          documentTemplatesOverride:
            body.documentTemplatesOverride && typeof body.documentTemplatesOverride === 'object'
              ? (body.documentTemplatesOverride as EdgeTenantDocumentTemplatesOverride)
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
      const [txRows, bookingRows, cashRows, configRows, tenantRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(tid)}&select=profile`
        ).catch(() => []),
        sbSelect(
          sb.url,
          sb.serviceKey,
          'mua_tenants',
          `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`
        ).catch(() => []),
      ]);
      const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
      const targetIdx = allTxs.findIndex((t) => String(t.id) === txId);
      if (targetIdx === -1) {
        return jsonResponse({ error: 'Transaksi pembayaran tidak ditemukan.' }, 404);
      }

      const existingTx = allTxs[targetIdx];
      const accounts = cashRows.map(mapRowToCashAccount);
      const nowIso = new Date().toISOString();
      const actorName = auth.user.name || auth.user.username || 'Admin';

      let editedAmount = Number(existingTx.amount) || 0;
      if (action === 'verify' && body.amount !== undefined && body.amount !== null && body.amount !== '') {
        const parsedAmount = Math.round(Number(body.amount));
        if (Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= 500000000) {
          editedAmount = parsedAmount;
        }
      }

      let editedAccountId = String(existingTx.accountId || '');
      let editedAccountName = String(existingTx.accountName || '');
      if (action === 'verify' && body.accountId) {
        const reqAccId = String(body.accountId).trim();
        const matchedAcc = accounts.find((a) => a.id === reqAccId);
        if (matchedAcc) {
          editedAccountId = String(matchedAcc.id || '');
          editedAccountName = String(matchedAcc.name || '');
        }
      }

      let editedMethod = String(existingTx.method || 'Transfer Bank');
      if (action === 'verify' && body.method) {
        const mRaw = String(body.method).trim();
        if (mRaw === 'Transfer Bank' || mRaw === 'QRIS' || mRaw === 'Tunai') {
          editedMethod = mRaw;
        }
      }

      let editedCategory = String(existingTx.category || 'dp');
      if (action === 'verify' && (body.category === 'dp' || body.category === 'pelunasan')) {
        editedCategory = body.category;
      }

      let editedDate = String(existingTx.date || nowIso.split('T')[0]);
      if (action === 'verify' && typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())) {
        editedDate = body.date.trim();
      }

      const editedNotes =
        action === 'verify' && typeof body.notes === 'string'
          ? body.notes.trim().slice(0, 300)
          : String(existingTx.notes || '');

      const updatedTx: Record<string, unknown> = {
        ...existingTx,
        amount: editedAmount,
        accountId: editedAccountId,
        accountName: editedAccountName,
        method: editedMethod,
        category: editedCategory,
        date: editedDate,
        notes: editedNotes,
        verificationStatus: action === 'verify' ? 'verified' : 'rejected',
        verifiedBy: actorName,
        verifiedAt: nowIso,
        rejectionReason: action === 'reject' ? rejectionReason : undefined,
      };
      allTxs[targetIdx] = updatedTx;

      await sbUpsert(sb.url, sb.serviceKey, 'mua_payment_transactions', [mapTxToRow(updatedTx, tid)]);

      let updatedBooking: Record<string, unknown> | undefined;
      let blNewlyIssued = false;
      const bookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const matchedBooking = updatedTx.bookingId
        ? bookings.find((b) => String(b.id) === String(updatedTx.bookingId))
        : undefined;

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

        let nextInCode = matchedBooking.inCode ? String(matchedBooking.inCode) : '';
        let nextInCreatedAt = matchedBooking.inCreatedAt;
        let nextBlCode = matchedBooking.blCode ? String(matchedBooking.blCode) : '';
        let nextStatus = String(matchedBooking.status || 'pending');
        let nextSoConfirmedAt = matchedBooking.soConfirmedAt;
        let nextBlConfirmedAt = matchedBooking.blConfirmedAt;

        if (action === 'verify' && verifiedIncomingTotal > 0) {
          const tCode = normalizeEdgeTenantCode(String(tenantRows[0]?.tenant_code || '01')) || '01';
          const ym = nowIso.slice(0, 7).replace('-', '');
          if (!nextInCode) {
            const inRegex =
              tCode === '01'
                ? new RegExp(`^IN(?:01)?${ym}(\\d{4,})$`)
                : new RegExp(`^IN${tCode}${ym}(\\d{4,})$`);
            let maxInSeq = 0;
            for (const b of bookings) {
              const m = String(b.inCode || '').trim().match(inRegex);
              if (m) {
                const seq = parseInt(m[1], 10);
                if (!Number.isNaN(seq) && seq > maxInSeq) maxInSeq = seq;
              }
            }
            nextInCode = `IN${tCode}${ym}${String(maxInSeq + 1).padStart(4, '0')}`;
            nextInCreatedAt = nowIso;
          }
          if (!nextBlCode) {
            const blRegex =
              tCode === '01'
                ? new RegExp(`^BL(?:01)?${ym}(\\d{4,})$`)
                : new RegExp(`^BL${tCode}${ym}(\\d{4,})$`);
            let maxBlSeq = 0;
            for (const b of bookings) {
              const m = String(b.blCode || '').trim().match(blRegex);
              if (m) {
                const seq = parseInt(m[1], 10);
                if (!Number.isNaN(seq) && seq > maxBlSeq) maxBlSeq = seq;
              }
            }
            nextBlCode = `BL${tCode}${ym}${String(maxBlSeq + 1).padStart(4, '0')}`;
            blNewlyIssued = true;
          }
          if (nextStatus === 'pending') {
            nextStatus = 'confirmed';
          }
          if (!nextSoConfirmedAt) nextSoConfirmedAt = nowIso;
          if (!nextBlConfirmedAt) nextBlConfirmedAt = nowIso;
        }

        updatedBooking = {
          ...matchedBooking,
          dpPaid: verifiedIncomingTotal,
          paymentStatus: nextPaymentStatus,
          status: nextStatus,
          inCode: nextInCode || matchedBooking.inCode,
          inCreatedAt: nextInCreatedAt || matchedBooking.inCreatedAt,
          blCode: nextBlCode || matchedBooking.blCode,
          soConfirmedAt: nextSoConfirmedAt,
          blConfirmedAt: nextBlConfirmedAt,
        };
        await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedBooking, tid)]);
      }

      let clientNotified = false;
      let ownerNotified = false;
      try {
        const profileVal =
          configRows[0]?.profile && typeof configRows[0].profile === 'object'
            ? (configRows[0].profile as Record<string, unknown>)
            : {};
        const atelierName = String(profileVal.atelierName || tenantRows[0]?.name || 'Bisnis');
        const ownerPhone = normalizeServerPhone(
          String(profileVal.ownerNotificationPhone || profileVal.whatsappNumber || '')
        );
        const clientPhone = normalizeServerPhone(String(matchedBooking?.clientPhone || ''));
        const soCode = String(updatedBooking?.soCode || matchedBooking?.bookingCode || '-');
        const inCode = String(updatedBooking?.inCode || updatedTx.invoiceCode || '-');
        const blCode = String(updatedBooking?.blCode || '-');
        const formattedAmount = `Rp ${editedAmount.toLocaleString('id-ID')}`;
        const newDpPaid = Number(updatedBooking?.dpPaid ?? 0);
        const totalPrice = Number(updatedBooking?.totalPrice ?? 0);
        const remainingAfter = Math.max(0, totalPrice - newDpPaid);
        const isPaidFull = updatedBooking?.paymentStatus === 'paid_in_full';

        if (action === 'verify') {
          if (clientPhone) {
            const clientMsg = [
              `*Pembayaran Terverifikasi* — ${atelierName}`,
              '',
              `Halo Kak *${String(matchedBooking?.clientName || updatedTx.clientName || 'Pelanggan')}*,`,
              `Pembayaran Anda telah kami verifikasi dan resmi tercatat.`,
              '',
              `No. Kwitansi: *${String(updatedTx.receiptCode || '-')}*`,
              `SO / Invoice: ${soCode} / ${inCode}`,
              blCode !== '-' ? `Kode Booking List: *${blCode}*` : null,
              `Nominal: *${formattedAmount}* (${editedCategory === 'pelunasan' ? 'Pelunasan' : 'DP'})`,
              `Metode: ${editedMethod} (${editedAccountName})`,
              `Status Pembayaran: *${isPaidFull ? 'LUNAS' : 'DP / Sebagian Diterima'}*`,
              remainingAfter > 0
                ? `Sisa Tagihan: Rp ${remainingAfter.toLocaleString('id-ID')}`
                : 'Sisa Tagihan: *Rp 0 (Lunas)*',
              blNewlyIssued ? '\nJadwal acara Anda kini telah resmi masuk ke Booking List kami.' : null,
              '',
              'Terima kasih atas kepercayaannya!',
            ]
              .filter((line) => line !== null)
              .join('\n');
            const cRes = await sendFonnteEdgeMessage(env, clientPhone, clientMsg, tid);
            clientNotified = Boolean(cRes.status);
          }

          if (ownerPhone) {
            const ownerMsg = [
              `*Konfirmasi Pembayaran Di-Approve* — ${atelierName}`,
              '',
              `Diverifikasi oleh: *${actorName}*`,
              `Client: ${String(matchedBooking?.clientName || updatedTx.clientName || '-')}`,
              `No. Kwitansi: ${String(updatedTx.receiptCode || '-')}`,
              `Dokumen: SO ${soCode} / IN ${inCode}${blCode !== '-' ? ` / BL ${blCode}` : ''}`,
              `Nominal Masuk Kas: *${formattedAmount}*`,
              `Akun Kas/Bank: *${editedAccountName}* (${editedMethod})`,
              `Status Booking: *${String(updatedBooking?.status || '-').toUpperCase()}* (${isPaidFull ? 'LUNAS' : `Sisa Rp ${remainingAfter.toLocaleString('id-ID')}`})`,
            ].join('\n');
            const oRes = await sendFonnteEdgeMessage(env, ownerPhone, ownerMsg, tid);
            ownerNotified = Boolean(oRes.status);
          }
        } else if (action === 'reject' && clientPhone) {
          const rejectMsg = [
            `*Bukti Pembayaran Perlu Diperbaiki* — ${atelierName}`,
            '',
            `Halo Kak *${String(matchedBooking?.clientName || updatedTx.clientName || 'Pelanggan')}*,`,
            `Mohon maaf, bukti pembayaran Anda dengan rincian berikut belum dapat kami verifikasi:`,
            '',
            `No. Kwitansi: ${String(updatedTx.receiptCode || '-')}`,
            `SO / Invoice: ${soCode} / ${inCode}`,
            `Nominal: ${formattedAmount}`,
            `Alasan: *${rejectionReason}*`,
            '',
            'Silakan unggah ulang bukti transfer yang sesuai melalui halaman *Cek Pesanan* di website kami. Terima kasih.',
          ].join('\n');
          const cRes = await sendFonnteEdgeMessage(env, clientPhone, rejectMsg, tid);
          clientNotified = Boolean(cRes.status);
        }
      } catch {
        // Best-effort notification failure must never roll back DB state
      }

      return jsonResponse({
        ok: true,
        transaction: updatedTx,
        booking: updatedBooking,
        blNewlyIssued,
        clientNotified,
        ownerNotified,
      });
    }

    const bookingCancelMatch = subPath.match(/^bookings\/([^/]+)\/cancel$/);
    if (bookingCancelMatch && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database belum terkonfigurasi di server.' }, 503);

      const bookingId = decodeURIComponent(bookingCancelMatch[1]);
      const tid = auth.effectiveTenantId || 'default';
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const reason = String(body.reason || '').trim();
      if (!bookingId || reason.length < 3) {
        return jsonResponse({ error: 'Alasan pembatalan wajib diisi minimal 3 karakter.' }, 400);
      }

      const isSafeReceipt = (raw?: unknown): boolean => {
        const s = String(raw || '').trim();
        if (!s) return false;
        if (/^\/api\/media\/r2\/(?:tenants\/[a-z0-9_-]+\/)?[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(s) && !s.includes('..')) return true;
        if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return true;
        try {
          const parsed = new URL(s);
          return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
        } catch {
          return false;
        }
      };

      const computeRefund = (policyRaw: unknown, pctRaw: unknown, amtRaw: unknown, paid: number) => {
        const safePaid = Math.max(0, Math.round(paid));
        const policy =
          policyRaw === 'percent' || policyRaw === 'custom' || policyRaw === 'full'
            ? (policyRaw as 'percent' | 'custom' | 'full')
            : 'forfeit';
        if (safePaid <= 0 || policy === 'forfeit') {
          return { refundPolicy: 'forfeit' as const, refundPercent: 0, refundAmount: 0 };
        }
        if (policy === 'full') return { refundPolicy: 'full' as const, refundPercent: 100, refundAmount: safePaid };
        if (policy === 'percent') {
          const pct = Math.max(0, Math.min(100, Math.round(Number(pctRaw) || 0)));
          return { refundPolicy: 'percent' as const, refundPercent: pct, refundAmount: Math.min(safePaid, Math.round((safePaid * pct) / 100)) };
        }
        const customAmt = Math.max(0, Math.min(safePaid, Math.round(Number(amtRaw) || 0)));
        return { refundPolicy: 'custom' as const, refundPercent: safePaid > 0 ? Math.round((customAmt / safePaid) * 100) : 0, refundAmount: customAmt };
      };

      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [bookingRows, txRows, cashRows, configRows, tenantRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_atelier_config', `id=eq.${encodeURIComponent(tid)}&select=profile`).catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_tenants', `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`).catch(() => []),
      ]);

      const allBookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const target = allBookings.find((b) => String(b.id || '') === bookingId);
      if (!target) return jsonResponse({ error: 'Data pesanan / Booking List tidak ditemukan.' }, 404);
      if (String(target.status || '') === 'cancelled') return jsonResponse({ error: 'Acara ini sudah berstatus dibatalkan.' }, 409);
      if (String(target.status || '') === 'completed') return jsonResponse({ error: 'Acara yang sudah selesai tidak dapat dibatalkan.' }, 409);
      const existingCancelReq =
        target.cancellationRequest && typeof target.cancellationRequest === 'object'
          ? (target.cancellationRequest as Record<string, unknown>)
          : null;
      if (existingCancelReq && String(existingCancelReq.status || '') === 'pending') {
        return jsonResponse({ error: 'Pengajuan pembatalan untuk booking ini sudah ada dan sedang menunggu approval.' }, 409);
      }

      const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
      const accounts = cashRows.map(mapRowToCashAccount) as Array<Record<string, unknown>>;
      const verifiedPaid = allTxs
        .filter((t) => String(t.bookingId || '') === bookingId && String(t.direction || '') === 'in' && (!t.verificationStatus || String(t.verificationStatus) === 'verified'))
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const paidTotal = Math.max(verifiedPaid, Number(target.dpPaid) || 0);
      const { refundPolicy, refundPercent, refundAmount } = computeRefund(body.refundPolicy, body.refundPercent, body.refundAmount, paidTotal);

      let refundAccountId = '';
      let refundAccountName = '';
      if (refundAmount > 0) {
        const reqAccId = String(body.refundAccountId || '').trim();
        if (!reqAccId) return jsonResponse({ error: 'Akun Kas / Bank sumber refund wajib dipilih.' }, 400);
        const matchedAcc = accounts.find((a) => String(a.id || '') === reqAccId);
        if (!matchedAcc) return jsonResponse({ error: 'Akun Kas / Bank sumber refund tidak valid atau tidak ditemukan.' }, 400);
        refundAccountId = String(matchedAcc.id || '');
        refundAccountName = String(matchedAcc.name || '');
      }

      const mRaw = String(body.refundMethod || 'Transfer Bank').trim();
      const refundMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' = mRaw === 'Tunai' ? 'Tunai' : mRaw === 'QRIS' ? 'QRIS' : 'Transfer Bank';
      const refundDateRaw = String(body.refundDate || '').trim();
      const nowIso = new Date().toISOString();
      const refundDate = /^\d{4}-\d{2}-\d{2}$/.test(refundDateRaw) ? refundDateRaw : nowIso.slice(0, 10);
      const sendWhatsApp = body.sendWhatsApp !== false;
      const actorName = auth.user.name || auth.user.username || auth.user.email;
      const actorRole = auth.user.role;

      // All roles (Admin, Owner, Super Admin) submit an approval request first.
      const updatedBooking = {
        ...target,
        cancellationRequest: {
          status: 'pending' as const,
          reason,
          refundPolicy,
          refundPercent,
          refundAmount,
          refundAccountId: refundAccountId || undefined,
          refundAccountName: refundAccountName || undefined,
          refundMethod: refundAmount > 0 ? refundMethod : undefined,
          refundDate: refundAmount > 0 ? refundDate : undefined,
          sendWhatsApp,
          requestedBy: actorName,
          requestedByRole: actorRole,
          requestedAt: nowIso,
        },
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedBooking, tid)]);
      let ownerNotified = false;
      try {
        const profileVal = configRows[0]?.profile && typeof configRows[0].profile === 'object' ? (configRows[0].profile as Record<string, unknown>) : {};
        const atelierName = String(profileVal.atelierName || tenantRows[0]?.name || 'Bisnis');
        const ownerPhone = normalizeServerPhone(String(profileVal.ownerNotificationPhone || profileVal.whatsappNumber || ''));
        if (ownerPhone) {
          const blCode = String(target.blCode || target.soCode || target.bookingCode || '-');
          const msg = [
            `*Pengajuan Pembatalan Acara (Butuh Approval)* — ${atelierName}`,
            '',
            `Diajukan oleh ${actorRole}: *${actorName}*`,
            `Client: ${String(target.clientName || '-')}`,
            `Kode Booking: *${blCode}*`,
            `Alasan: ${reason}`,
            `Usulan Refund: *Rp ${refundAmount.toLocaleString('id-ID')}* (${refundPercent}%)`,
            '',
            'Silakan buka menu *Approval* di dashboard untuk memverifikasi, menyetujui, atau menolak.',
          ].join('\n');
          const oRes = await sendFonnteEdgeMessage(env, ownerPhone, msg, tid);
          ownerNotified = Boolean(oRes.status);
        }
      } catch {
        // best effort
      }
      return jsonResponse({ ok: true, mode: 'requested', booking: updatedBooking, ownerNotified });
    }

    const bookingCancelApprovalMatch = subPath.match(/^bookings\/([^/]+)\/cancel-approval$/);
    if (bookingCancelApprovalMatch && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Hanya Owner atau Super Admin yang dapat memproses approval.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database belum terkonfigurasi di server.' }, 503);

      const bookingId = decodeURIComponent(bookingCancelApprovalMatch[1]);
      const tid = auth.effectiveTenantId || 'default';
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const action = body.action === 'reject' ? 'reject' : 'approve';
      const reviewNotes = String(body.reviewNotes || '').trim();

      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [bookingRows, txRows, cashRows, configRows, tenantRows, userRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_atelier_config', `id=eq.${encodeURIComponent(tid)}&select=profile,homepage_config,integration_config`),
        sbSelect(sb.url, sb.serviceKey, 'mua_tenants', `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`).catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_users', `tenant_id=eq.${encodeURIComponent(tid)}&select=name,username,email,whatsapp,role`).catch(() => []),
      ]);

      const allBookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const target = allBookings.find((b) => String(b.id || '') === bookingId);
      if (!target) return jsonResponse({ error: 'Data pesanan tidak ditemukan.' }, 404);
      const pendingReq = target.cancellationRequest && typeof target.cancellationRequest === 'object' ? (target.cancellationRequest as Record<string, unknown>) : null;
      if (!pendingReq || String(pendingReq.status || '') !== 'pending') {
        return jsonResponse({ error: 'Tidak ada pengajuan pembatalan berstatus pending.' }, 409);
      }

      const actorName = auth.user.name || auth.user.username || auth.user.email;
      const nowIso = new Date().toISOString();
      const profileVal = configRows[0]?.profile && typeof configRows[0].profile === 'object' ? (configRows[0].profile as Record<string, unknown>) : {};
      const atelierName = String(profileVal.atelierName || tenantRows[0]?.name || 'Bisnis');
      const ownerPhone = normalizeServerPhone(String(profileVal.ownerNotificationPhone || profileVal.whatsappNumber || ''));
      const soCode = String(target.soCode || target.bookingCode || '-');
      const inCode = String(target.inCode || '-');
      const blCode = String(target.blCode || '-');
      const docRef = String(target.blCode || target.soCode || target.inCode || target.bookingCode || '-');

      if (action === 'reject') {
        const finalNotes = reviewNotes || 'Pengajuan pembatalan ditolak.';
        const updatedBooking = {
          ...target,
          cancellationRequest: {
            ...pendingReq,
            status: 'rejected',
            reviewedBy: actorName,
            reviewedAt: nowIso,
            reviewNotes: finalNotes,
          },
        };
        await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedBooking, tid)]);
        let requesterNotified = false;
        try {
          const reqNameLower = String(pendingReq.requestedBy || '').trim().toLowerCase();
          const matchedUser = userRows.find((u) => {
            const nm = String(u.name || '').trim().toLowerCase();
            const un = String(u.username || '').trim().toLowerCase();
            const em = String(u.email || '').trim().toLowerCase();
            return reqNameLower && (nm === reqNameLower || un === reqNameLower || em === reqNameLower);
          });
          const reqPhone = normalizeServerPhone(String(matchedUser?.whatsapp || ''));
          const rejectMsg = [
            `*Pengajuan Pembatalan Ditolak* — ${atelierName}`, '',
            `Ditinjau oleh: *${actorName}*`,
            `Client: ${String(target.clientName || '-')}`,
            `Kode Booking: *${docRef}*`,
            `Catatan: ${finalNotes}`, '',
            'Jadwal acara tetap aktif.',
          ].join('\n');
          if (reqPhone) {
            const rRes = await sendFonnteEdgeMessage(env, reqPhone, rejectMsg, tid);
            requesterNotified = Boolean(rRes.status);
          } else if (ownerPhone && pendingReq.requestedByRole === 'Admin') {
            const oRes = await sendFonnteEdgeMessage(env, ownerPhone, rejectMsg, tid);
            requesterNotified = Boolean(oRes.status);
          }
        } catch {
          // best effort
        }
        return jsonResponse({ ok: true, action: 'reject', booking: updatedBooking, requesterNotified });
      }

      const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
      const accounts = cashRows.map(mapRowToCashAccount) as Array<Record<string, unknown>>;
      const verifiedPaid = allTxs
        .filter((t) => String(t.bookingId || '') === bookingId && String(t.direction || '') === 'in' && (!t.verificationStatus || String(t.verificationStatus) === 'verified'))
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const paidTotal = Math.max(verifiedPaid, Number(target.dpPaid) || 0);

      const policyRaw = body.refundPolicy !== undefined ? body.refundPolicy : pendingReq.refundPolicy;
      const policy = policyRaw === 'percent' || policyRaw === 'custom' || policyRaw === 'full' ? (policyRaw as 'percent' | 'custom' | 'full') : 'forfeit';
      let refundPercent = 0;
      let refundAmount = 0;
      if (paidTotal > 0 && policy !== 'forfeit') {
        if (policy === 'full') {
          refundPercent = 100;
          refundAmount = paidTotal;
        } else if (policy === 'percent') {
          refundPercent = Math.max(0, Math.min(100, Math.round(Number(body.refundPercent !== undefined ? body.refundPercent : pendingReq.refundPercent) || 0)));
          refundAmount = Math.min(paidTotal, Math.round((paidTotal * refundPercent) / 100));
        } else {
          refundAmount = Math.max(0, Math.min(paidTotal, Math.round(Number(body.refundAmount !== undefined ? body.refundAmount : pendingReq.refundAmount) || 0)));
          refundPercent = paidTotal > 0 ? Math.round((refundAmount / paidTotal) * 100) : 0;
        }
      }

      let refundAccountId = '';
      let refundAccountName = '';
      if (refundAmount > 0) {
        const reqAccId = String(body.refundAccountId || pendingReq.refundAccountId || '').trim();
        if (!reqAccId) return jsonResponse({ error: 'Akun Kas / Bank sumber refund wajib dipilih sebelum menyetujui.' }, 400);
        const matchedAcc = accounts.find((a) => String(a.id || '') === reqAccId);
        if (!matchedAcc) return jsonResponse({ error: 'Akun Kas / Bank sumber refund tidak valid atau tidak ditemukan.' }, 400);
        refundAccountId = String(matchedAcc.id || '');
        refundAccountName = String(matchedAcc.name || '');
      }

      const pendingToReject = allTxs.filter(
        (t) => String(t.bookingId || '') === bookingId && String(t.direction || '') === 'in' && String(t.verificationStatus || '') === 'pending'
      );
      if (pendingToReject.length > 0) {
        await sbUpsert(
          sb.url,
          sb.serviceKey,
          'mua_payment_transactions',
          pendingToReject.map((ptx) =>
            mapTxToRow({ ...ptx, verificationStatus: 'rejected', rejectionReason: 'Acara dibatalkan', verifiedBy: actorName, verifiedAt: nowIso }, tid)
          )
        );
      }

      const mRaw = String(body.refundMethod || pendingReq.refundMethod || 'Transfer Bank').trim();
      const refundMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' = mRaw === 'Tunai' ? 'Tunai' : mRaw === 'QRIS' ? 'QRIS' : 'Transfer Bank';
      const refundDateRaw = String(body.refundDate || pendingReq.refundDate || '').trim();
      const refundDate = /^\d{4}-\d{2}-\d{2}$/.test(refundDateRaw) ? refundDateRaw : nowIso.slice(0, 10);
      const sendWhatsApp = body.sendWhatsApp !== undefined ? Boolean(body.sendWhatsApp) : pendingReq.sendWhatsApp !== false;
      const cancelReason = String(pendingReq.reason || 'Pembatalan acara');

      let createdExpense: Record<string, unknown> | null = null;
      if (refundAmount > 0) {
        const existingCfg = configRows[0]?.integration_config && typeof configRows[0].integration_config === 'object' ? ({ ...(configRows[0].integration_config as Record<string, unknown>) }) : {};
        const existingMeta = existingCfg.catalogMeta && typeof existingCfg.catalogMeta === 'object' ? ({ ...(existingCfg.catalogMeta as Record<string, unknown>) }) : {};
        const expenses = Array.isArray(existingMeta.expenses) ? (existingMeta.expenses as Array<Record<string, unknown>>).filter((x) => x && typeof x === 'object') : [];
        const tCode = normalizeEdgeTenantCode(String(tenantRows[0]?.tenant_code || '01')) || '01';
        const parts = refundDate.split('-');
        const ym = parts.length >= 2 ? `${parts[0]}${parts[1]}` : nowIso.slice(0, 7).replace('-', '');
        const rx = tCode === '01' ? new RegExp(`^CR(?:${tCode})?${ym}(\\d{4,})$`) : new RegExp(`^CR${tCode}${ym}(\\d{4,})$`);
        let maxSeq = 0;
        for (const exp of expenses) {
          const m = String(exp.expenseCode || '').trim().match(rx);
          if (m) {
            const seq = parseInt(m[1], 10);
            if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
          }
        }
        const crCode = `CR${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
        createdExpense = {
          id: `exp_cr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          expenseCode: crCode,
          date: refundDate,
          expenseType: 'Refund Pembatalan',
          title: `Refund Pembatalan ${docRef} — ${String(target.clientName || 'Client')}`,
          description: `Alasan: ${cancelReason}. Refund ${refundPercent}% (${refundMethod}). Wajib edit untuk upload bukti transfer & referensi bank agar kas terpotong.`,
          amount: refundAmount,
          cashAccountId: refundAccountId,
          accountName: refundAccountName,
          status: 'approved',
          refundMethod,
          isCancellationRefund: true,
          linkedBookingId: bookingId,
          linkedBookingCode: docRef,
          submittedBy: String(pendingReq.requestedBy || actorName),
          submittedByRole: String(pendingReq.requestedByRole || 'Admin'),
          approvedBy: actorName,
          approvedAt: nowIso,
          createdAt: nowIso,
        };
        const existingConfigRow =
          configRows[0] && typeof configRows[0] === 'object'
            ? (configRows[0] as Record<string, unknown>)
            : {};
        const safeProfile =
          existingConfigRow.profile && typeof existingConfigRow.profile === 'object'
            ? existingConfigRow.profile
            : { atelierName };
        const safeHomepageConfig =
          existingConfigRow.homepage_config && typeof existingConfigRow.homepage_config === 'object'
            ? existingConfigRow.homepage_config
            : {};
        await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [{
          id: tid,
          tenant_id: sanitizeTenantId(tid),
          profile: safeProfile,
          homepage_config: safeHomepageConfig,
          integration_config: { ...existingCfg, catalogMeta: { ...existingMeta, expenses: [createdExpense, ...expenses] } },
          updated_at: nowIso,
        }]);
      }

      const updatedBooking = {
        ...target,
        status: 'cancelled',
        cancelledAt: nowIso,
        cancelledBy: actorName,
        cancellationReason: cancelReason,
        refundPolicy: policy,
        refundPercent,
        refundAmount,
        refundAccountId: refundAccountId || undefined,
        refundAccountName: refundAccountName || undefined,
        refundMethod: refundAmount > 0 ? refundMethod : undefined,
        refundDate: refundAmount > 0 ? refundDate : undefined,
        refundExpenseId: createdExpense ? String(createdExpense.id) : undefined,
        refundExpenseCode: createdExpense ? String(createdExpense.expenseCode) : undefined,
        cancellationRequest: {
          ...pendingReq,
          status: 'approved',
          refundPolicy: policy,
          refundPercent,
          refundAmount,
          refundAccountId: refundAccountId || undefined,
          refundAccountName: refundAccountName || undefined,
          refundMethod: refundAmount > 0 ? refundMethod : undefined,
          refundDate: refundAmount > 0 ? refundDate : undefined,
          refundExpenseId: createdExpense ? String(createdExpense.id) : undefined,
          refundExpenseCode: createdExpense ? String(createdExpense.expenseCode) : undefined,
          sendWhatsApp,
          reviewedBy: actorName,
          reviewedAt: nowIso,
          reviewNotes: reviewNotes || undefined,
        },
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedBooking, tid)]);

      let clientNotified = false;
      let ownerNotified = false;
      if (sendWhatsApp) {
        try {
          const clientPhone = normalizeServerPhone(String(target.clientPhone || ''));
          const refundText = refundAmount > 0 && createdExpense
            ? `Pengembalian Dana (Refund): *Rp ${refundAmount.toLocaleString('id-ID')}* (${refundPercent}%) via ${refundMethod}\nNomor Pengeluaran: *${String(createdExpense.expenseCode)}* (sedang menunggu proses transfer & bukti bank)`
            : 'Kebijakan Dana: *Tidak ada pengembalian dana (DP Hangus / 0%)*';
          if (clientPhone) {
            const cRes = await sendFonnteEdgeMessage(env, clientPhone, [
              `*Pemberitahuan Pembatalan Acara* — ${atelierName}`, '',
              `Halo Kak *${String(target.clientName || 'Pelanggan')}*,`,
              `Dengan ini kami mengonfirmasi bahwa pembatalan jadwal pesanan Anda telah disetujui.`, '',
              `Dokumen: SO ${soCode} / IN ${inCode}${blCode !== '-' ? ` / BL ${blCode}` : ''}`,
              `Alasan: ${cancelReason}`, refundText, '',
              refundAmount > 0
                ? 'Kami akan mengirimkan informasi kembali setelah transfer refund selesai beserta nomor referensinya.'
                : 'Jika ada pertanyaan lebih lanjut, silakan hubungi admin kami. Terima kasih.',
            ].join('\n'), tid);
            clientNotified = Boolean(cRes.status);
          }
          if (ownerPhone) {
            const oRes = await sendFonnteEdgeMessage(env, ownerPhone, [
              `*Approval Pembatalan Disetujui* — ${atelierName}`, '',
              `Disetujui oleh: *${actorName}*`,
              `Client: ${String(target.clientName || '-')}`,
              `Dokumen: SO ${soCode} / IN ${inCode}${blCode !== '-' ? ` / BL ${blCode}` : ''}`,
              `Alasan: ${cancelReason}`, refundText,
              createdExpense
                ? '\nLangkah selanjutnya: buka menu *Pengeluaran*, klik *Edit* pada nomor CR di atas, upload bukti transfer & isi referensi bank agar saldo kas terpotong.'
                : '',
            ].filter(Boolean).join('\n'), tid);
            ownerNotified = Boolean(oRes.status);
          }
        } catch {
          // best effort
        }
      }

      return jsonResponse({
        ok: true,
        action: 'approve',
        booking: updatedBooking,
        createdExpense,
        refundTransaction: null,
        rejectedPendingCount: pendingToReject.length,
        clientNotified,
        ownerNotified,
      });
    }

    const disburseRefundMatch = subPath.match(/^expenses\/([^/]+)\/disburse-refund$/);
    if (disburseRefundMatch && method === 'POST') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Hanya Owner atau Super Admin yang dapat mencairkan refund.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database belum terkonfigurasi di server.' }, 503);

      const expenseId = decodeURIComponent(disburseRefundMatch[1]);
      const tid = auth.effectiveTenantId || 'default';
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const bankReference = String(body.bankReference || '').trim().slice(0, 120);
      const safeReceiptUrl = sanitizeEdgeDisplayUrl(body.receiptUrl, { allowPdfDataUrl: true });
      const sendWhatsApp = body.sendWhatsApp !== false;

      if (!expenseId) return jsonResponse({ error: 'ID pengeluaran tidak valid.' }, 400);
      if (!safeReceiptUrl) return jsonResponse({ error: 'Bukti transfer refund wajib diunggah sebelum menyimpan.' }, 400);
      if (bankReference.length < 2) return jsonResponse({ error: 'Nomor referensi bank wajib diisi.' }, 400);

      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [configRows, cashRows, txRows, bookingRows, tenantRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_atelier_config', `id=eq.${encodeURIComponent(tid)}&select=profile,homepage_config,integration_config`),
        sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_tenants', `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`).catch(() => []),
      ]);

      const existingCfg = configRows[0]?.integration_config && typeof configRows[0].integration_config === 'object' ? ({ ...(configRows[0].integration_config as Record<string, unknown>) }) : {};
      const existingMeta = existingCfg.catalogMeta && typeof existingCfg.catalogMeta === 'object' ? ({ ...(existingCfg.catalogMeta as Record<string, unknown>) }) : {};
      const expenses = Array.isArray(existingMeta.expenses) ? (existingMeta.expenses as Array<Record<string, unknown>>).filter((x) => x && typeof x === 'object') : [];
      const targetIdx = expenses.findIndex((e) => String(e.id || '') === expenseId);
      if (targetIdx === -1) return jsonResponse({ error: 'Dokumen pengeluaran refund (CR) tidak ditemukan.' }, 404);
      const targetExp = expenses[targetIdx];
      const isCrRefund = Boolean(targetExp.isCancellationRefund) || String(targetExp.expenseCode || '').toUpperCase().startsWith('CR');
      if (!isCrRefund) return jsonResponse({ error: 'Dokumen ini bukan pengeluaran refund pembatalan (CR).' }, 400);
      if (String(targetExp.status || '') === 'rejected') return jsonResponse({ error: 'Pengeluaran refund yang ditolak tidak dapat dicairkan.' }, 409);

      const accounts = cashRows.map(mapRowToCashAccount) as Array<Record<string, unknown>>;
      const requestedAccId = String(body.cashAccountId || targetExp.cashAccountId || '').trim();
      if (!requestedAccId) return jsonResponse({ error: 'Akun Kas / Bank sumber refund wajib dipilih.' }, 400);
      const matchedAcc = accounts.find((a) => String(a.id || '') === requestedAccId);
      if (!matchedAcc) return jsonResponse({ error: 'Akun Kas / Bank sumber refund tidak valid.' }, 400);
      const refundAccountId = String(matchedAcc.id || '');
      const refundAccountName = String(matchedAcc.name || '');

      const mRaw = String(body.refundMethod || targetExp.refundMethod || 'Transfer Bank').trim();
      const refundMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' = mRaw === 'Tunai' ? 'Tunai' : mRaw === 'QRIS' ? 'QRIS' : 'Transfer Bank';
      const nowIso = new Date().toISOString();
      const dateRaw = String(body.date || targetExp.date || '').trim();
      const refundDate = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : nowIso.slice(0, 10);
      const actorName = auth.user.name || auth.user.username || auth.user.email;
      const amount = Math.max(0, Math.round(Number(targetExp.amount) || 0));
      if (amount <= 0) return jsonResponse({ error: 'Nominal refund tidak valid.' }, 400);

      const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
      const allBookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const linkedBookingId = String(targetExp.linkedBookingId || '');
      const linkedBooking = linkedBookingId ? allBookings.find((b) => String(b.id || '') === linkedBookingId) || null : null;
      const docRef = String(targetExp.linkedBookingCode || linkedBooking?.inCode || linkedBooking?.blCode || linkedBooking?.soCode || linkedBooking?.bookingCode || '-');
      const crCode = String(targetExp.expenseCode || '');

      const existingTxId = String(targetExp.refundTransactionId || '');
      const existingTx = existingTxId ? allTxs.find((t) => String(t.id || '') === existingTxId) : null;
      const tCode = normalizeEdgeTenantCode(String(tenantRows[0]?.tenant_code || '01')) || '01';
      let refundReceiptCode = existingTx ? String(existingTx.receiptCode || targetExp.refundReceiptCode || '') : '';
      if (!refundReceiptCode) {
        const parts = refundDate.split('-');
        const ym = parts.length >= 2 ? `${parts[0]}${parts[1]}` : nowIso.slice(0, 7).replace('-', '');
        const rx = tCode === '01' ? new RegExp(`^RF(?:${tCode})?${ym}(\\d{4,})$`) : new RegExp(`^RF${tCode}${ym}(\\d{4,})$`);
        let maxSeq = 0;
        for (const tx of allTxs) {
          const m = String(tx.receiptCode || '').trim().match(rx);
          if (m) {
            const seq = parseInt(m[1], 10);
            if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
          }
        }
        refundReceiptCode = `RF${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
      }

      const refundTx: Record<string, unknown> = existingTx
        ? {
            ...existingTx,
            date: refundDate,
            accountId: refundAccountId,
            accountName: refundAccountName,
            method: refundMethod,
            receiptUrl: safeReceiptUrl,
            notes: `Refund Pembatalan ${docRef} [${crCode}] · Ref Bank: ${bankReference}`,
            verifiedBy: actorName,
            verifiedAt: nowIso,
          }
        : {
            id: `tx_rf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            receiptCode: refundReceiptCode,
            date: refundDate,
            bookingId: linkedBookingId || undefined,
            clientCode: linkedBooking?.clientCode ? String(linkedBooking.clientCode) : undefined,
            clientName: linkedBooking?.clientName ? String(linkedBooking.clientName) : undefined,
            invoiceCode: docRef,
            accountId: refundAccountId,
            accountName: refundAccountName,
            direction: 'out',
            category: 'refund',
            amount,
            method: refundMethod,
            notes: `Refund Pembatalan ${docRef} [${crCode}] · Ref Bank: ${bankReference}`,
            createdAt: nowIso,
            verificationStatus: 'verified',
            receiptUrl: safeReceiptUrl,
            submittedBy: 'admin',
            verifiedBy: actorName,
            verifiedAt: nowIso,
          };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_payment_transactions', [mapTxToRow(refundTx, tid)]);

      const updatedExpense: Record<string, unknown> = {
        ...targetExp,
        date: refundDate,
        cashAccountId: refundAccountId,
        accountName: refundAccountName,
        refundMethod,
        bankReference,
        receiptUrl: safeReceiptUrl,
        description: body.description !== undefined ? String(body.description).trim().slice(0, 1000) : targetExp.description,
        status: 'paid',
        isCancellationRefund: true,
        paidBy: targetExp.paidBy ? String(targetExp.paidBy) : actorName,
        paidAt: targetExp.paidAt ? String(targetExp.paidAt) : nowIso,
        refundTransactionId: String(refundTx.id),
        refundReceiptCode,
      };
      const nextExpenses = expenses.map((e, idx) => (idx === targetIdx ? updatedExpense : e));
      const existingConfigRow =
        configRows[0] && typeof configRows[0] === 'object'
          ? (configRows[0] as Record<string, unknown>)
          : {};
      const safeProfile =
        existingConfigRow.profile && typeof existingConfigRow.profile === 'object'
          ? existingConfigRow.profile
          : { atelierName: String(tenantRows[0]?.name || 'Aura Atelier Makeup') };
      const safeHomepageConfig =
        existingConfigRow.homepage_config && typeof existingConfigRow.homepage_config === 'object'
          ? existingConfigRow.homepage_config
          : {};
      await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [{
        id: tid,
        tenant_id: sanitizeTenantId(tid),
        profile: safeProfile,
        homepage_config: safeHomepageConfig,
        integration_config: { ...existingCfg, catalogMeta: { ...existingMeta, expenses: nextExpenses } },
        updated_at: nowIso,
      }]);

      let updatedBooking: Record<string, unknown> | null = null;
      if (linkedBooking) {
        const prevReq = linkedBooking.cancellationRequest && typeof linkedBooking.cancellationRequest === 'object' ? (linkedBooking.cancellationRequest as Record<string, unknown>) : null;
        updatedBooking = {
          ...linkedBooking,
          refundAccountId,
          refundAccountName,
          refundMethod,
          refundDate,
          refundReceiptUrl: safeReceiptUrl,
          refundReceiptCode,
          refundBankRef: bankReference,
          refundExpenseId: expenseId,
          refundExpenseCode: crCode,
          cancellationRequest: prevReq
            ? { ...prevReq, refundAccountId, refundAccountName, refundMethod, refundDate, refundReceiptUrl: safeReceiptUrl, refundReceiptCode, refundBankRef: bankReference, refundExpenseId: expenseId, refundExpenseCode: crCode }
            : undefined,
        };
        await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(updatedBooking, tid)]);
      }

      let clientNotified = false;
      let ownerNotified = false;
      if (sendWhatsApp && !existingTx) {
        try {
          const profileVal = configRows[0]?.profile && typeof configRows[0].profile === 'object' ? (configRows[0].profile as Record<string, unknown>) : {};
          const atelierName = String(profileVal.atelierName || tenantRows[0]?.name || 'Bisnis');
          const ownerPhone = normalizeServerPhone(String(profileVal.ownerNotificationPhone || profileVal.whatsappNumber || ''));
          const clientPhone = normalizeServerPhone(String(linkedBooking?.clientPhone || ''));
          if (clientPhone) {
            const cRes = await sendFonnteEdgeMessage(env, clientPhone, [
              `*Bukti Transfer Refund Pembatalan* — ${atelierName}`, '',
              linkedBooking ? `Halo Kak *${String(linkedBooking.clientName || 'Pelanggan')}*,` : '',
              `Dana refund pembatalan pesanan *${docRef}* telah ditransfer.`, '',
              `Nomor Pengeluaran: *${crCode}*`,
              `Nomor Kuitansi Kas: *${refundReceiptCode}*`,
              `Nominal: *Rp ${amount.toLocaleString('id-ID')}*`,
              `Metode: ${refundMethod} (${refundAccountName})`,
              `Referensi Bank: *${bankReference}*`,
              `Tanggal Transfer: ${refundDate}`, '',
              'Silakan cek mutasi rekening Anda. Terima kasih.',
            ].filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n'), tid);
            clientNotified = Boolean(cRes.status);
          }
          if (ownerPhone) {
            const oRes = await sendFonnteEdgeMessage(env, ownerPhone, [
              `*Refund Pembatalan Selesai (Kas Terpotong)* — ${atelierName}`, '',
              `Diproses oleh: *${actorName}*`,
              `Dokumen: *${docRef}* · ${crCode} · ${refundReceiptCode}`,
              `Nominal: *Rp ${amount.toLocaleString('id-ID')}*`,
              `Sumber Kas: ${refundAccountName} (${refundMethod})`,
              `Referensi Bank: *${bankReference}*`,
            ].join('\n'), tid);
            ownerNotified = Boolean(oRes.status);
          }
        } catch {
          // best effort
        }
      }

      return jsonResponse({ ok: true, expense: updatedExpense, booking: updatedBooking, refundTransaction: refundTx, clientNotified, ownerNotified });
    }

    if (subPath === 'admin/notifications' && method === 'GET') {
      const auth = await resolveAuthUser(request, env, url);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env);
      const tid = auth.effectiveTenantId || 'default';
      if (!sb) {
        return jsonResponse({
          ok: true,
          tenantId: tid,
          pendingPaymentsCount: 0,
          pendingBookingsCount: 0,
          totalUnread: 0,
          items: [],
          latestSignature: '0|0|',
        });
      }

      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
      const [txRows, bookingRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions', tenantFilter),
        sbSelect(sb.url, sb.serviceKey, 'mua_bookings', tenantFilter),
      ]);

      const pendingTxs = txRows
        .map(mapRowToTx)
        .filter((t) => t.direction === 'in' && t.verificationStatus === 'pending')
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      const allBookingsNotif = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
      const pendingBookings = allBookingsNotif
        .filter((b) => String(b.status || '') === 'pending')
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      const pendingCancellations = allBookingsNotif
        .filter((b) => {
          const reqObj =
            b.cancellationRequest && typeof b.cancellationRequest === 'object'
              ? (b.cancellationRequest as Record<string, unknown>)
              : null;
          return String(b.status || '') !== 'cancelled' && String(reqObj?.status || '') === 'pending';
        })
        .sort((a, b) => {
          const reqA = (a.cancellationRequest || {}) as Record<string, unknown>;
          const reqB = (b.cancellationRequest || {}) as Record<string, unknown>;
          return String(reqB.requestedAt || '').localeCompare(String(reqA.requestedAt || ''));
        });

      const items = [
        ...pendingCancellations.slice(0, 10).map((b) => {
          const reqObj = (b.cancellationRequest || {}) as Record<string, unknown>;
          return {
            id: `cancel_${String(b.id)}`,
            type: 'cancellation_pending' as const,
            title: `Approval Pembatalan (${String(b.blCode || b.soCode || '-')})`,
            subtitle: `${String(b.clientName || 'Client')} · Refund Rp ${(Number(reqObj.refundAmount) || 0).toLocaleString('id-ID')} (${Number(reqObj.refundPercent) || 0}%)`,
            refCode: String(b.blCode || b.soCode || b.bookingCode || ''),
            amount: Number(reqObj.refundAmount) || 0,
            createdAt: String(reqObj.requestedAt || b.createdAt || ''),
            targetTab: 'approvals' as const,
          };
        }),
        ...pendingTxs.slice(0, 10).map((tx) => ({
          id: String(tx.id),
          type: 'payment_pending' as const,
          title: `Bukti Transfer (${String(tx.receiptCode || '-')})`,
          subtitle: `${String(tx.clientName || 'Client')} · Rp ${(Number(tx.amount) || 0).toLocaleString('id-ID')} · ${String(tx.method || 'Transfer Bank')}`,
          refCode: String(tx.invoiceCode || ''),
          amount: Number(tx.amount) || 0,
          createdAt: String(tx.createdAt || ''),
          targetTab: 'payment-receive' as const,
        })),
        ...pendingBookings.slice(0, 10).map((b) => ({
          id: String(b.id),
          type: 'booking_pending' as const,
          title: `Sales Order Baru (${String(b.soCode || b.bookingCode || '-')})`,
          subtitle: `${String(b.clientName || 'Client')} · ${String(b.serviceName || 'Layanan')}`,
          refCode: String(b.inCode || b.soCode || b.bookingCode || ''),
          amount: Number(b.totalPrice) || 0,
          createdAt: String(b.createdAt || ''),
          targetTab: 'sales-order' as const,
        })),
      ]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 15);

      const latestTs = items[0]?.createdAt || '';
      const latestSignature = `${pendingTxs.length}|${pendingBookings.length}|${pendingCancellations.length}|${latestTs}`;

      return jsonResponse({
        ok: true,
        tenantId: tid,
        pendingPaymentsCount: pendingTxs.length,
        pendingBookingsCount: pendingBookings.length,
        pendingCancellationsCount: pendingCancellations.length,
        totalUnread: pendingTxs.length + pendingBookings.length + pendingCancellations.length,
        items,
        latestSignature,
      });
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

      const contentType = String(body.contentType || '').split(';')[0].trim().toLowerCase();
      const ext = getAllowedMimeExtension(contentType);
      if (!ext) {
        return jsonResponse(
          { error: 'Format gambar tidak didukung atau gagal diproses.' },
          400
        );
      }

      const rawBase64 = String(body.base64Data || '');
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!cleanBase64) return jsonResponse({ error: 'Konten gambar kosong.' }, 400);

      const bytes = base64ToUint8Array(cleanBase64);
      if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
        return jsonResponse(
          { error: 'Ukuran file gambar tidak valid atau melebihi batas maksimum 2 MB.' },
          400
        );
      }
      if (!isValidImageBinary(bytes, contentType)) {
        return jsonResponse(
          { error: 'File yang dikirim bukan gambar yang valid.' },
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
          httpMetadata: { contentType },
        });
        return jsonResponse(
          {
            ok: true,
            url: publicUrl,
            key: objectKey,
            format: ext === 'jpg' ? 'jpeg' : ext,
            contentType,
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
              'Layanan penyimpanan media belum tersedia. Hubungi Super Admin untuk mengaktifkan penyimpanan.',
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
        contentType,
        bodyBytes: bytes,
      });

      if (!uploadRes.ok) {
        return jsonResponse({ error: 'Gagal mengunggah gambar. Silakan coba lagi.' }, 502);
      }

      return jsonResponse(
        {
          ok: true,
          url: publicUrl,
          key: objectKey,
          format: ext === 'jpg' ? 'jpeg' : ext,
          contentType,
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
        return jsonResponse({ error: 'Layanan media belum tersedia.' }, 404);
      }

      const result = await executeR2SignedRequest({
        method: 'GET',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
      });
      if (!result.ok) return jsonResponse({ error: 'Gambar tidak ditemukan.' }, 404);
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
        return jsonResponse({ error: 'Anda tidak memiliki hak akses untuk menghapus media ini.' }, 403);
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
        return jsonResponse({ error: 'Anda tidak memiliki akses ke media tenant lain.' }, 403);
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
        return jsonResponse({ error: 'Layanan penyimpanan media belum tersedia.' }, 503);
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
        return jsonResponse({ error: 'Gagal menghapus media. Silakan coba lagi.' }, 502);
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
