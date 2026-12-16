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
  list(options?: { limit?: number }): Promise<{ objects: unknown[] }>;
}

interface PagesEnv {
  AUTH_SECRET?: string;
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
  username: string;
  email: string;
  name: string;
  role: UserRole;
  password_hash: string;
  created_at: string;
}

interface TokenPayload {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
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
}

const VALID_ROLES: UserRole[] = ['Super Admin', 'Owner', 'Admin', 'Client'];
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const ALLOWED_MEDIA_FOLDERS = new Set([
  'logos',
  'packages',
  'portfolio',
  'hero',
  'blog',
  'receipts',
  'misc',
]);

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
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

const SUPABASE_ALL_TABLES = [...SUPABASE_CORE_TABLES, 'mua_users'];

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

function jsonResponse(data: unknown, status = 200): Response {
  return withSecurityHeaders(
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  );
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
    username: u.username,
    email: u.email,
    name: u.name,
    role: u.role,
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

// --- ROW MAPPERS ---

function mapPackageToRow(pkg: Record<string, unknown>) {
  return {
    id: pkg.id,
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

function mapBookingToRow(b: Record<string, unknown>) {
  return {
    id: b.id,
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
    reminder_status: b.reminderStatus || {},
    reminder_logs: Array.isArray(b.reminderLogs) ? b.reminderLogs : [],
  };
}

function mapRowToBooking(row: Record<string, unknown>) {
  return {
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
    reminderStatus: row.reminder_status || {},
    reminderLogs: Array.isArray(row.reminder_logs) ? row.reminder_logs : [],
  };
}

function mapPortfolioToRow(item: Record<string, unknown>) {
  return {
    id: item.id,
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

function mapReviewToRow(rev: Record<string, unknown>) {
  return {
    id: rev.id,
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

function mapScheduleToRow(s: Record<string, unknown>) {
  return {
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

function mapCashAccountToRow(acc: Record<string, unknown>) {
  return {
    id: acc.id,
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

function mapTxToRow(tx: Record<string, unknown>) {
  return {
    id: tx.id,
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
    notes: tx.notes || null,
    created_at: tx.createdAt || new Date().toISOString(),
  };
}

function mapRowToTx(row: Record<string, unknown>) {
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
    notes: row.notes || undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

// --- INTEGRATION CONFIG & ENV DIAGNOSTICS ---

function getEnvDiagnostics(env: PagesEnv) {
  return {
    hasFonnteToken: Boolean(env.FONNTE_API_TOKEN?.trim()),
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

async function readIntegrationConfig(env: PagesEnv): Promise<IntegrationRuntimeConfig> {
  let saved: Partial<IntegrationRuntimeConfig> = {};
  const sb = getSupabaseServerCreds(env);
  if (sb) {
    try {
      const rows = await sbSelect(sb.url, sb.serviceKey, 'mua_atelier_config', 'id=eq.default&select=*');
      if (rows[0]?.integration_config && typeof rows[0].integration_config === 'object') {
        saved = rows[0].integration_config as Partial<IntegrationRuntimeConfig>;
      }
    } catch {
      saved = {};
    }
  }

  return {
    supabaseUrl: String(env.SUPABASE_URL || saved.supabaseUrl || '').trim(),
    supabaseAnonKey: String(env.SUPABASE_ANON_KEY || saved.supabaseAnonKey || '').trim(),
    supabaseSyncEnabled: saved.supabaseSyncEnabled ?? Boolean(sb),
    r2AccountId: String(env.R2_ACCOUNT_ID || saved.r2AccountId || '').trim(),
    r2BucketName: String(env.R2_BUCKET_NAME || saved.r2BucketName || '').trim(),
    r2PublicDomain: String(env.R2_PUBLIC_DOMAIN || saved.r2PublicDomain || '').trim(),
    autoSendConfirmation: saved.autoSendConfirmation ?? true,
    autoSendReminderH3: saved.autoSendReminderH3 ?? true,
    autoSendReminderH1: saved.autoSendReminderH1 ?? true,
  };
}

async function writeIntegrationConfig(
  env: PagesEnv,
  patch: Partial<IntegrationRuntimeConfig>
): Promise<IntegrationRuntimeConfig> {
  const sb = getSupabaseServerCreds(env);
  const current = await readIntegrationConfig(env);
  const next: IntegrationRuntimeConfig = {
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
    autoSendConfirmation:
      patch.autoSendConfirmation !== undefined
        ? Boolean(patch.autoSendConfirmation)
        : current.autoSendConfirmation,
    autoSendReminderH3:
      patch.autoSendReminderH3 !== undefined
        ? Boolean(patch.autoSendReminderH3)
        : current.autoSendReminderH3,
    autoSendReminderH1:
      patch.autoSendReminderH1 !== undefined
        ? Boolean(patch.autoSendReminderH1)
        : current.autoSendReminderH1,
  };

  if (sb) {
    try {
      const existing = await sbSelect(
        sb.url,
        sb.serviceKey,
        'mua_atelier_config',
        'id=eq.default&select=*'
      );
      const row = existing[0] || {};
      await sbUpsert(sb.url, sb.serviceKey, 'mua_atelier_config', [
        {
          id: 'default',
          profile: row.profile || {},
          homepage_config: row.homepage_config || {},
          integration_config: next,
          updated_at: new Date().toISOString(),
        },
      ]);
    } catch {
      // ignore if table not initialized yet
    }
  }
  return next;
}

// --- SUPABASE SYNC ---

async function pushPayloadToSupabase(
  safeUrl: string,
  serviceKey: string,
  payload: Record<string, unknown>
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  if (Array.isArray(payload.packages)) {
    const rows = payload.packages.map((p) => mapPackageToRow(p as Record<string, unknown>));
    await sbUpsert(safeUrl, serviceKey, 'mua_packages', rows);
    counts.packages = rows.length;
  }
  if (Array.isArray(payload.bookings)) {
    const rows = payload.bookings.map((b) => mapBookingToRow(b as Record<string, unknown>));
    await sbUpsert(safeUrl, serviceKey, 'mua_bookings', rows);
    counts.bookings = rows.length;
  }
  if (Array.isArray(payload.portfolio)) {
    const rows = payload.portfolio.map((p) => mapPortfolioToRow(p as Record<string, unknown>));
    await sbUpsert(safeUrl, serviceKey, 'mua_portfolio', rows);
    counts.portfolio = rows.length;
  }
  if (Array.isArray(payload.reviews)) {
    const rows = payload.reviews.map((r) => mapReviewToRow(r as Record<string, unknown>));
    await sbUpsert(safeUrl, serviceKey, 'mua_reviews', rows);
    counts.reviews = rows.length;
  }
  if (Array.isArray(payload.schedule)) {
    const rows = payload.schedule.map((s) => mapScheduleToRow(s as Record<string, unknown>));
    await sbUpsert(safeUrl, serviceKey, 'mua_schedule_blocks', rows, 'date');
    counts.schedule = rows.length;
  }
  if (Array.isArray(payload.cashAccounts)) {
    const rows = payload.cashAccounts.map((a) => mapCashAccountToRow(a as Record<string, unknown>));
    await sbUpsert(safeUrl, serviceKey, 'mua_cash_accounts', rows);
    counts.cashAccounts = rows.length;
  }
  if (Array.isArray(payload.paymentTransactions)) {
    const rows = payload.paymentTransactions.map((t) => mapTxToRow(t as Record<string, unknown>));
    await sbUpsert(safeUrl, serviceKey, 'mua_payment_transactions', rows);
    counts.paymentTransactions = rows.length;
  }
  if (payload.profile || payload.homepageConfig) {
    const existing = await sbSelect(
      safeUrl,
      serviceKey,
      'mua_atelier_config',
      'id=eq.default&select=*'
    ).catch(() => []);
    const row = existing[0] || {};
    await sbUpsert(safeUrl, serviceKey, 'mua_atelier_config', [
      {
        id: 'default',
        profile: payload.profile || row.profile || {},
        homepage_config: payload.homepageConfig || row.homepage_config || {},
        integration_config: row.integration_config || {},
        updated_at: new Date().toISOString(),
      },
    ]);
    counts.config = 1;
  }
  return counts;
}

async function pullAllFromSupabase(safeUrl: string, serviceKey: string) {
  const [pkgRows, bookingRows, portRows, reviewRows, scheduleRows, cashRows, txRows, configRows] =
    await Promise.all([
      sbSelect(safeUrl, serviceKey, 'mua_packages'),
      sbSelect(safeUrl, serviceKey, 'mua_bookings'),
      sbSelect(safeUrl, serviceKey, 'mua_portfolio'),
      sbSelect(safeUrl, serviceKey, 'mua_reviews'),
      sbSelect(safeUrl, serviceKey, 'mua_schedule_blocks'),
      sbSelect(safeUrl, serviceKey, 'mua_cash_accounts'),
      sbSelect(safeUrl, serviceKey, 'mua_payment_transactions'),
      sbSelect(safeUrl, serviceKey, 'mua_atelier_config'),
    ]);

  const configRow = configRows.find((r) => r.id === 'default') || configRows[0];
  return {
    packages: pkgRows.length > 0 ? pkgRows.map(mapRowToPackage) : undefined,
    bookings: bookingRows.length > 0 ? bookingRows.map(mapRowToBooking) : undefined,
    portfolio: portRows.length > 0 ? portRows.map(mapRowToPortfolio) : undefined,
    reviews: reviewRows.length > 0 ? reviewRows.map(mapRowToReview) : undefined,
    schedule: scheduleRows.length > 0 ? scheduleRows.map(mapRowToSchedule) : undefined,
    cashAccounts: cashRows.length > 0 ? cashRows.map(mapRowToCashAccount) : undefined,
    paymentTransactions: txRows.length > 0 ? txRows.map(mapRowToTx) : undefined,
    profile:
      configRow?.profile && Object.keys(configRow.profile as Record<string, unknown>).length > 0
        ? (configRow.profile as Record<string, unknown>)
        : undefined,
    homepageConfig:
      configRow?.homepage_config &&
      Object.keys(configRow.homepage_config as Record<string, unknown>).length > 0
        ? (configRow.homepage_config as Record<string, unknown>)
        : undefined,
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
  method: 'GET' | 'PUT';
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

// --- FONNTE EDGE HELPERS ---

async function testFonnteEdgeDevice(env: PagesEnv) {
  const token = String(env.FONNTE_API_TOKEN || '').trim();
  if (!token) {
    return {
      status: false,
      message:
        'FONNTE_API_TOKEN belum diset di Environment Variables / Secrets Cloudflare Pages.',
    };
  }
  try {
    const res = await fetch('https://api.fonnte.com/device', {
      method: 'POST',
      headers: { Authorization: token },
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (data?.status) {
      return {
        status: true,
        message: `Terhubung dengan WhatsApp: ${String(data.device || 'WhatsApp Device Aktif')} (Paket: ${String(data.package || 'Aktif')})`,
        device: String(data.device || ''),
      };
    }
    return {
      status: false,
      message: String(
        data?.reason ||
          data?.message ||
          'Token Fonnte tidak valid atau perangkat WhatsApp belum scan QR.'
      ),
    };
  } catch {
    return { status: false, message: 'Gagal menghubungi server Fonnte.' };
  }
}

async function sendFonnteEdgeMessage(env: PagesEnv, targetPhone: string, message: string) {
  const token = String(env.FONNTE_API_TOKEN || '').trim();
  if (!token) {
    return {
      status: false,
      message: 'FONNTE_API_TOKEN belum diset di Secrets Cloudflare Pages.',
    };
  }
  const normalized = normalizeServerPhone(targetPhone);
  if (normalized.length < 9 || normalized.length > 16) {
    return { status: false, message: 'Nomor WhatsApp tujuan tidak valid.' };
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
      message: String(
        data?.message ||
          (data?.status
            ? 'Pesan berhasil dikirim melalui Fonnte Gateway.'
            : 'Gagal mengirim pesan melalui Fonnte.')
      ),
      id: Array.isArray(data?.id) ? (data.id as string[]) : undefined,
    };
  } catch (err: unknown) {
    return {
      status: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi Fonnte.',
    };
  }
}

// --- AUTH HELPERS ---

async function ensureInitialSuperAdmin(env: PagesEnv, safeUrl: string, serviceKey: string) {
  const users = (await sbSelect(safeUrl, serviceKey, 'mua_users')) as unknown as StoredUser[];
  const superEmail = String(env.SUPER_ADMIN_EMAIL || '64.iklas@gmail.com')
    .trim()
    .toLowerCase();
  const superPassword = String(env.SUPER_ADMIN_PASSWORD || '123456');

  const existing = users.find((u) => u.email.toLowerCase() === superEmail);
  if (!existing && !users.some((u) => u.role === 'Super Admin')) {
    const newAdmin: StoredUser = {
      id: 'user-super-admin-1',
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
  env: PagesEnv
): Promise<{ user: StoredUser | null; errorStatus?: number; errorMessage?: string }> {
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
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return {
      user: null,
      errorStatus: 401,
      errorMessage: 'Sesi login tidak ditemukan atau telah kedaluwarsa.',
    };
  }
  const payload = await verifyAuthToken(match[1], secret);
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
  return { user: rows[0] };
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

      const users = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);
      const user = users.find(
        (u) => u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier
      );

      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return jsonResponse({ error: 'Username/Email atau password salah.' }, 401);
      }

      const token = await createAuthToken(user, secret);
      return jsonResponse({ token, user: sanitizeUser(user) });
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

      const users = await ensureInitialSuperAdmin(env, sb.url, sb.serviceKey);
      if (users.some((u) => u.email.toLowerCase() === email)) {
        return jsonResponse({ error: 'Email tersebut sudah terdaftar.' }, 409);
      }
      if (users.some((u) => u.username.toLowerCase() === username)) {
        return jsonResponse({ error: 'Username tersebut sudah digunakan.' }, 409);
      }

      const newUser: StoredUser = {
        id: `user-${crypto.randomUUID()}`,
        username,
        email,
        name,
        role: 'Client',
        password_hash: await hashPassword(password),
        created_at: new Date().toISOString(),
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [newUser]);
      const token = await createAuthToken(newUser, secret);
      return jsonResponse({ token, user: sanitizeUser(newUser) }, 201);
    }

    if (subPath === 'auth/me' && method === 'GET') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      return jsonResponse({ user: sanitizeUser(auth.user) });
    }

    if (subPath === 'auth/change-password' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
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

    // 2. USER & ROLE MANAGEMENT
    if (subPath === 'users' && method === 'GET') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' }, 403);
      }
      const sb = getSupabaseServerCreds(env)!;
      const users = (await sbSelect(sb.url, sb.serviceKey, 'mua_users')) as unknown as StoredUser[];
      return jsonResponse({ users: users.map(sanitizeUser) });
    }

    if (subPath === 'users' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env)!;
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

      const users = (await sbSelect(sb.url, sb.serviceKey, 'mua_users')) as unknown as StoredUser[];
      if (users.some((u) => u.email.toLowerCase() === email)) {
        return jsonResponse({ error: 'Email tersebut sudah terdaftar.' }, 409);
      }
      if (users.some((u) => u.username.toLowerCase() === username)) {
        return jsonResponse({ error: 'Username tersebut sudah digunakan.' }, 409);
      }

      const newUser: StoredUser = {
        id: `user-${crypto.randomUUID()}`,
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
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const targetId = decodeURIComponent(subPath.slice('users/'.length));
      const sb = getSupabaseServerCreds(env)!;
      const users = (await sbSelect(sb.url, sb.serviceKey, 'mua_users')) as unknown as StoredUser[];
      const target = users.find((u) => u.id === targetId);
      if (!target) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);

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
          users.filter((u) => u.role === 'Super Admin').length <= 1
        ) {
          return jsonResponse({ error: 'Tidak dapat menghapus Super Admin terakhir.' }, 400);
        }
        await sbDeleteById(sb.url, sb.serviceKey, 'mua_users', target.id);
        return jsonResponse({ ok: true });
      }

      const body = await parseJsonBody(request);
      const updated = { ...target };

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
          users.filter((u) => u.role === 'Super Admin').length <= 1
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
        if (users.some((u) => u.id !== target.id && u.username.toLowerCase() === username)) {
          return jsonResponse({ error: 'Username sudah digunakan akun lain.' }, 409);
        }
        updated.username = username;
      }
      if (body.email !== undefined) {
        const email = String(body.email).trim().toLowerCase();
        if (!isValidEmail(email)) return jsonResponse({ error: 'Format email tidak valid.' }, 400);
        if (users.some((u) => u.id !== target.id && u.email.toLowerCase() === email)) {
          return jsonResponse({ error: 'Email sudah digunakan akun lain.' }, 409);
        }
        updated.email = email;
      }
      if (body.password !== undefined && String(body.password).length > 0) {
        const pw = String(body.password);
        if (pw.length < 6) return jsonResponse({ error: 'Password baru minimal 6 karakter.' }, 400);
        updated.password_hash = await hashPassword(pw);
      }

      await sbUpsert(sb.url, sb.serviceKey, 'mua_users', [updated]);
      return jsonResponse({ user: sanitizeUser(updated) });
    }

    // 3. PERSISTENT STORE ROUTES (SUPABASE BACKED)
    if (subPath === 'store/bootstrap' && method === 'GET') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) {
        return jsonResponse({ roleScope: 'public', data: {} });
      }
      const authHeader = request.headers.get('authorization') || '';
      const secret = getAuthSecret(env);
      let authUser: StoredUser | null = null;
      if (secret && authHeader.match(/^Bearer\s+(.+)$/i)) {
        const authRes = await resolveAuthUser(request, env);
        authUser = authRes.user;
      }

      const isStaff = authUser && ['Super Admin', 'Owner', 'Admin'].includes(authUser.role);
      const isClient = authUser && authUser.role === 'Client';

      const [pkgRows, portRows, reviewRows, scheduleRows, configRows] = await Promise.all([
        sbSelect(sb.url, sb.serviceKey, 'mua_packages').catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_portfolio').catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_reviews').catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_schedule_blocks').catch(() => []),
        sbSelect(sb.url, sb.serviceKey, 'mua_atelier_config').catch(() => []),
      ]);

      const configRow = configRows.find((r) => r.id === 'default') || configRows[0];
      const profile =
        configRow?.profile && Object.keys(configRow.profile as Record<string, unknown>).length > 0
          ? configRow.profile
          : undefined;
      const homepageConfig =
        configRow?.homepage_config &&
        Object.keys(configRow.homepage_config as Record<string, unknown>).length > 0
          ? configRow.homepage_config
          : undefined;

      const packages = pkgRows.length > 0 ? pkgRows.map(mapRowToPackage) : undefined;
      const portfolio = portRows.length > 0 ? portRows.map(mapRowToPortfolio) : undefined;
      const reviews =
        reviewRows.length > 0
          ? reviewRows
              .map(mapRowToReview)
              .filter((r) => isStaff || r.isPublished !== false)
          : undefined;
      const schedule = scheduleRows.length > 0 ? scheduleRows.map(mapRowToSchedule) : undefined;

      const bookingRows = await sbSelect(sb.url, sb.serviceKey, 'mua_bookings').catch(() => []);
      const allBookings = bookingRows.map(mapRowToBooking);

      if (isStaff) {
        const [cashRows, txRows, integrations] = await Promise.all([
          sbSelect(sb.url, sb.serviceKey, 'mua_cash_accounts').catch(() => []),
          sbSelect(sb.url, sb.serviceKey, 'mua_payment_transactions').catch(() => []),
          readIntegrationConfig(env),
        ]);
        return jsonResponse({
          roleScope: 'staff',
          data: {
            packages,
            portfolio,
            reviews,
            schedule,
            profile,
            homepageConfig,
            bookings: bookingRows.length > 0 ? allBookings : undefined,
            cashAccounts: cashRows.length > 0 ? cashRows.map(mapRowToCashAccount) : undefined,
            paymentTransactions: txRows.length > 0 ? txRows.map(mapRowToTx) : undefined,
          },
          integrations,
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
        }));

      return jsonResponse({
        roleScope: isClient ? 'client' : 'public',
        data: {
          packages,
          portfolio,
          reviews,
          schedule,
          profile,
          homepageConfig,
          bookings: clientBookings,
          bookedSlots,
        },
      });
    }

    if (subPath === 'store/sync' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner', 'Admin'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const sb = getSupabaseServerCreds(env)!;
      const body = await parseJsonBody(request);
      await pushPayloadToSupabase(sb.url, sb.serviceKey, body);
      return jsonResponse({ ok: true, updatedAt: new Date().toISOString() });
    }

    if (subPath === 'public/bookings' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database server belum dikonfigurasi.' }, 500);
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

      const sanitizedBooking: Record<string, unknown> = {
        ...booking,
        id: String(booking.id || `booking-${Date.now()}`).slice(0, 80),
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
        clientName: String(booking.clientName).trim().slice(0, 120),
        clientPhone: normalizeServerPhone(String(booking.clientPhone)),
        clientEmail: booking.clientEmail ? String(booking.clientEmail).trim().slice(0, 120) : undefined,
        eventLocation: String(booking.eventLocation || '').trim().slice(0, 400),
        notes: booking.notes ? String(booking.notes).trim().slice(0, 500) : undefined,
        dpPaid: 0,
        paymentStatus: 'unpaid',
        status: 'pending',
      };

      await sbUpsert(sb.url, sb.serviceKey, 'mua_bookings', [mapBookingToRow(sanitizedBooking)]);

      const integrations = await readIntegrationConfig(env);
      const hasFonnte = Boolean(env.FONNTE_API_TOKEN?.trim());
      if (integrations.autoSendConfirmation && hasFonnte) {
        const catLabel =
          validCat === 'both'
            ? 'Decor & Makeup'
            : validCat === 'decor'
            ? 'Decor'
            : 'Makeup';
        const extraLines = [
          sanitizedBooking.decorEventType
            ? `🎀 *Dekorasi*: ${String(sanitizedBooking.decorEventType)}${
                sanitizedBooking.decorWidthMeters
                  ? ` (Lebar ${String(sanitizedBooking.decorWidthMeters)} m)`
                  : ''
              }`
            : '',
          sanitizedBooking.partnerName
            ? `💍 *Pasangan*: ${String(sanitizedBooking.partnerName)}`
            : '',
          sanitizedBooking.akadTime
            ? `🕌 *Jam Akad*: ${String(sanitizedBooking.akadTime)} WIB`
            : '',
          Number(sanitizedBooking.additionalMakeupCount || 0) > 0
            ? `💄 *Make up tambahan*: ${String(sanitizedBooking.additionalMakeupCount)} orang`
            : '',
        ]
          .filter(Boolean)
          .join('\n');
        const waMsg = `*KONFIRMASI BOOKING DEKORASI & MAKEUP* ✨\n\nHalo Kak *${String(sanitizedBooking.clientName)}*, pemesanan Anda telah tercatat!\n\n📋 *Kode Booking*: #${String(sanitizedBooking.bookingCode || sanitizedBooking.soCode || '-')}\n🏷️ *Kategori*: ${catLabel}\n✨ *Paket*: ${String(sanitizedBooking.serviceName)}\n${extraLines ? `${extraLines}\n` : ''}📅 *Tanggal*: ${String(sanitizedBooking.eventDate)} (${String(sanitizedBooking.eventTime || '-')} WIB)\n📍 *Alamat*: ${String(sanitizedBooking.eventLocation)}\n\nTim kami akan segera menghubungi Anda untuk verifikasi jadwal & DP. Terima kasih!`;
        context.waitUntil(
          sendFonnteEdgeMessage(env, String(sanitizedBooking.clientPhone), waMsg).catch(() => {})
        );
      }

      return jsonResponse(
        {
          ok: true,
          autoConfirmationEnabled: Boolean(integrations.autoSendConfirmation && hasFonnte),
        },
        201
      );
    }

    if (subPath === 'public/reviews' && method === 'POST') {
      const sb = getSupabaseServerCreds(env);
      if (!sb) return jsonResponse({ error: 'Database server belum dikonfigurasi.' }, 500);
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

      const sanitizedReview: Record<string, unknown> = {
        ...review,
        id: String(review.id || `review-${Date.now()}`).slice(0, 80),
        clientName: String(review.clientName).trim().slice(0, 100),
        eventType: String(review.eventType || 'Layanan Rias').trim().slice(0, 80),
        rating: Math.min(5, Math.max(1, Number(review.rating || 5))),
        comment: String(review.comment).trim().slice(0, 1000),
      };
      await sbUpsert(sb.url, sb.serviceKey, 'mua_reviews', [mapReviewToRow(sanitizedReview)]);
      return jsonResponse({ ok: true }, 201);
    }

    // 4. INTEGRATIONS CONFIG
    if (subPath === 'integrations/status' && method === 'GET') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      return jsonResponse({
        env: getEnvDiagnostics(env),
        config: await readIntegrationConfig(env),
      });
    }

    if (subPath === 'integrations/config' && method === 'PUT') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const body = await parseJsonBody(request);
      const rawSupabaseUrl =
        body.supabaseUrl !== undefined ? String(body.supabaseUrl).trim() : undefined;
      if (rawSupabaseUrl && !validateSafeHttpsUrl(rawSupabaseUrl)) {
        return jsonResponse(
          { error: 'Supabase URL harus menggunakan HTTPS publik yang valid.' },
          400
        );
      }
      const rawR2AccountId =
        body.r2AccountId !== undefined ? String(body.r2AccountId).trim() : undefined;
      if (rawR2AccountId && !validateR2AccountId(rawR2AccountId)) {
        return jsonResponse({ error: 'Format Cloudflare Account ID tidak valid.' }, 400);
      }
      const rawR2Bucket =
        body.r2BucketName !== undefined ? String(body.r2BucketName).trim().toLowerCase() : undefined;
      if (rawR2Bucket && !validateR2BucketName(rawR2Bucket)) {
        return jsonResponse({ error: 'Format nama R2 Bucket tidak valid.' }, 400);
      }
      const rawR2Domain =
        body.r2PublicDomain !== undefined ? String(body.r2PublicDomain).trim() : undefined;
      if (rawR2Domain && !validateSafeHttpsUrl(rawR2Domain)) {
        return jsonResponse(
          { error: 'R2 Public Domain harus berupa URL HTTPS publik yang valid.' },
          400
        );
      }

      const updated = await writeIntegrationConfig(env, {
        supabaseUrl: rawSupabaseUrl,
        supabaseAnonKey:
          body.supabaseAnonKey !== undefined ? String(body.supabaseAnonKey).trim() : undefined,
        supabaseSyncEnabled:
          body.supabaseSyncEnabled !== undefined ? Boolean(body.supabaseSyncEnabled) : undefined,
        r2AccountId: rawR2AccountId,
        r2BucketName: rawR2Bucket,
        r2PublicDomain: rawR2Domain,
        autoSendConfirmation:
          body.autoSendConfirmation !== undefined ? Boolean(body.autoSendConfirmation) : undefined,
        autoSendReminderH3:
          body.autoSendReminderH3 !== undefined ? Boolean(body.autoSendReminderH3) : undefined,
        autoSendReminderH1:
          body.autoSendReminderH1 !== undefined ? Boolean(body.autoSendReminderH1) : undefined,
      });

      return jsonResponse({ ok: true, config: updated, env: getEnvDiagnostics(env) });
    }

    // 5. FONNTE SERVER PROXY
    if (subPath === 'fonnte/test' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const result = await testFonnteEdgeDevice(env);
      return jsonResponse(result, result.status ? 200 : 400);
    }

    if (subPath === 'fonnte/send' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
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
      const result = await sendFonnteEdgeMessage(env, targetPhone, message);
      return jsonResponse(result, result.status ? 200 : 400);
    }

    // 6. CLOUDFLARE R2 MEDIA ROUTES (SUPPORTS NATIVE BINDING OR S3 SIGV4)
    if (subPath === 'r2/test' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }

      if (env.R2_BUCKET) {
        await env.R2_BUCKET.list({ limit: 1 });
        return jsonResponse({
          success: true,
          message:
            'Koneksi R2 Binding Cloudflare Pages aktif dan siap menyimpan seluruh unggahan media secara permanen!',
        });
      }

      const body = await parseJsonBody(request);
      const cfg = await readIntegrationConfig(env);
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
      const auth = await resolveAuthUser(request, env);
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
      if (!ext) {
        return jsonResponse(
          { error: 'Format file tidak didukung. Gunakan JPG, PNG, WebP, GIF, atau SVG.' },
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

      const randomHex = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
      const fileName = `${Date.now()}-${randomHex}.${ext}`;
      const objectKey = `${folder}/${fileName}`;
      const cfg = await readIntegrationConfig(env);
      const safeDomain = validateSafeHttpsUrl(cfg.r2PublicDomain);
      const publicUrl = safeDomain ? `${safeDomain}/${objectKey}` : `/api/media/r2/${objectKey}`;

      if (env.R2_BUCKET) {
        await env.R2_BUCKET.put(objectKey, toArrayBuffer(bytes), {
          httpMetadata: { contentType },
        });
        return jsonResponse(
          { ok: true, url: publicUrl, key: objectKey, storage: 'cloudflare_r2' },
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
          400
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
        return jsonResponse({ error: `Gagal mengunggah ke R2 (HTTP ${uploadRes.status}).` }, 502);
      }

      return jsonResponse(
        { ok: true, url: publicUrl, key: objectKey, storage: 'cloudflare_r2' },
        201
      );
    }

    if (subPath.startsWith('media/r2/') && method === 'GET') {
      const rest = subPath.slice('media/r2/'.length).split('/');
      if (rest.length !== 2) return jsonResponse({ error: 'Path media tidak valid.' }, 400);
      const folder = sanitizeFolder(rest[0]);
      const filename = rest[1] || '';
      if (!/^[a-zA-Z0-9._-]{4,120}$/.test(filename) || filename.includes('..')) {
        return jsonResponse({ error: 'Nama file tidak valid.' }, 400);
      }
      const objectKey = `${folder}/${filename}`;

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

      const cfg = await readIntegrationConfig(env);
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

    // 7. SUPABASE MANAGEMENT ROUTES
    if (subPath === 'supabase/test' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const body = await parseJsonBody(request);
      const cfg = await readIntegrationConfig(env);
      const safeUrl = validateSafeHttpsUrl(String(body.supabaseUrl || cfg.supabaseUrl || ''));
      const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
      const apiKey = serviceKey || String(body.supabaseAnonKey || cfg.supabaseAnonKey || '').trim();
      if (!safeUrl || !apiKey) {
        return jsonResponse(
          {
            success: false,
            message: 'Supabase Project URL (HTTPS) dan Service Role / Anon Key wajib diisi.',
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
        usingServiceRole: Boolean(serviceKey),
      });
    }

    if (subPath === 'supabase/push' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const body = await parseJsonBody(request);
      const cfg = await readIntegrationConfig(env);
      const safeUrl = validateSafeHttpsUrl(String(body.supabaseUrl || cfg.supabaseUrl || ''));
      const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
      if (!safeUrl || !serviceKey) {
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
      const counts = await pushPayloadToSupabase(safeUrl, serviceKey, snapshot);
      return jsonResponse({
        success: true,
        message: 'Seluruh data berhasil disinkronkan ke database Supabase.',
        counts,
      });
    }

    if (subPath === 'supabase/pull' && method === 'POST') {
      const auth = await resolveAuthUser(request, env);
      if (!auth.user) return jsonResponse({ error: auth.errorMessage }, auth.errorStatus || 401);
      if (!['Super Admin', 'Owner'].includes(auth.user.role)) {
        return jsonResponse({ error: 'Anda tidak memiliki hak akses.' }, 403);
      }
      const body = await parseJsonBody(request);
      const cfg = await readIntegrationConfig(env);
      const safeUrl = validateSafeHttpsUrl(String(body.supabaseUrl || cfg.supabaseUrl || ''));
      const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
      if (!safeUrl || !serviceKey) {
        return jsonResponse(
          {
            success: false,
            message: 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diset di Secrets Cloudflare Pages.',
          },
          400
        );
      }
      const data = await pullAllFromSupabase(safeUrl, serviceKey);
      return jsonResponse({
        success: true,
        message: 'Data berhasil ditarik dari database Supabase.',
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
