import crypto from 'crypto';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  MESSAGE_TEMPLATE_DEFINITIONS,
} from './src/lib/messageTemplates.ts';
import { sanitizeChangelogEntries } from './src/data/changelogData.ts';
import type { ChangelogEntry, MessageTemplateKey, MessageTemplatesMap } from './src/types/mua.ts';

export interface IntegrationRuntimeConfig {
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
  changelogs: ChangelogEntry[];
}

// Runtime memory cache for integration UI settings only when env vars are not yet connected to Supabase
let runtimeIntegrationOverlay: Partial<IntegrationRuntimeConfig> = {};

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
  for (const def of MESSAGE_TEMPLATE_DEFINITIONS) {
    const key = def.key as MessageTemplateKey;
    const item = input[key];
    const itemObj = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    let defaultEnabled = DEFAULT_MESSAGE_TEMPLATES[key].enabled;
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
          : DEFAULT_MESSAGE_TEMPLATES[key].content,
    };
  }
  return result;
}

export interface AtelierDbPayload {
  packages?: unknown[];
  portfolio?: unknown[];
  reviews?: unknown[];
  bookings?: unknown[];
  schedule?: unknown[];
  profile?: Record<string, unknown>;
  homepageConfig?: Record<string, unknown>;
  cashAccounts?: unknown[];
  paymentTransactions?: unknown[];
  promotions?: unknown[];
  serviceCategories?: unknown[];
  eventTypes?: unknown[];
  expenses?: unknown[];
  updatedAt?: string;
}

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

export function getSupabaseCreds(): { url: string; serviceKey: string } | null {
  const rawUrl = String(
    process.env.SUPABASE_URL || runtimeIntegrationOverlay.supabaseUrl || ''
  ).trim();
  const safeUrl = validateSafeHttpsUrl(rawUrl);
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!safeUrl || !serviceKey) return null;
  return { url: safeUrl, serviceKey };
}

export async function readIntegrationConfig(): Promise<IntegrationRuntimeConfig> {
  let saved: Partial<IntegrationRuntimeConfig> = { ...runtimeIntegrationOverlay };
  const creds = getSupabaseCreds();

  if (creds) {
    try {
      const rows = await selectSupabaseTable(
        creds.url,
        creds.serviceKey,
        'mua_atelier_config',
        'id=eq.default&select=*'
      );
      const rawCfg = rows[0]?.integration_config;
      if (rawCfg && typeof rawCfg === 'object') {
        saved = {
          ...saved,
          ...(rawCfg as Partial<IntegrationRuntimeConfig>),
        };
      }
    } catch {
      // Keep env + runtime overlay if table not yet created
    }
  }

  const templates = sanitizeMessageTemplatesMap(saved.messageTemplates, {
    autoSendConfirmation: saved.autoSendConfirmation,
    autoSendReminderH3: saved.autoSendReminderH3,
    autoSendReminderH1: saved.autoSendReminderH1,
  });

  return {
    supabaseUrl: String(process.env.SUPABASE_URL || saved.supabaseUrl || '').trim(),
    supabaseAnonKey: String(process.env.SUPABASE_ANON_KEY || saved.supabaseAnonKey || '').trim(),
    supabaseSyncEnabled:
      saved.supabaseSyncEnabled !== undefined ? Boolean(saved.supabaseSyncEnabled) : Boolean(creds),
    r2AccountId: String(process.env.R2_ACCOUNT_ID || saved.r2AccountId || '').trim(),
    r2BucketName: String(process.env.R2_BUCKET_NAME || saved.r2BucketName || '').trim(),
    r2PublicDomain: String(process.env.R2_PUBLIC_DOMAIN || saved.r2PublicDomain || '').trim(),
    autoSendConfirmation: saved.autoSendConfirmation ?? templates.order_created.enabled,
    autoSendReminderH3: saved.autoSendReminderH3 ?? templates.reminder_h3.enabled,
    autoSendReminderH1: saved.autoSendReminderH1 ?? templates.reminder_h1.enabled,
    messageTemplates: templates,
    changelogs: sanitizeChangelogEntries(saved.changelogs),
  };
}

export async function writeIntegrationConfig(
  patch: Partial<Omit<IntegrationRuntimeConfig, 'messageTemplates' | 'changelogs'>> & {
    messageTemplates?: Partial<MessageTemplatesMap>;
    changelogs?: ChangelogEntry[];
  }
): Promise<IntegrationRuntimeConfig> {
  const current = await readIntegrationConfig();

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

  const next: IntegrationRuntimeConfig = {
    supabaseUrl: patch.supabaseUrl !== undefined ? patch.supabaseUrl.trim() : current.supabaseUrl,
    supabaseAnonKey:
      patch.supabaseAnonKey !== undefined ? patch.supabaseAnonKey.trim() : current.supabaseAnonKey,
    supabaseSyncEnabled:
      patch.supabaseSyncEnabled !== undefined
        ? Boolean(patch.supabaseSyncEnabled)
        : current.supabaseSyncEnabled,
    r2AccountId: patch.r2AccountId !== undefined ? patch.r2AccountId.trim() : current.r2AccountId,
    r2BucketName: patch.r2BucketName !== undefined ? patch.r2BucketName.trim() : current.r2BucketName,
    r2PublicDomain:
      patch.r2PublicDomain !== undefined ? patch.r2PublicDomain.trim() : current.r2PublicDomain,
    autoSendConfirmation: finalAutoConfirm,
    autoSendReminderH3: finalAutoH3,
    autoSendReminderH1: finalAutoH1,
    messageTemplates: mergedTemplates,
    changelogs:
      patch.changelogs !== undefined
        ? sanitizeChangelogEntries(patch.changelogs)
        : sanitizeChangelogEntries(current.changelogs),
  };

  runtimeIntegrationOverlay = next;

  const creds = getSupabaseCreds();
  if (creds) {
    const existingRows = await selectSupabaseTable(
      creds.url,
      creds.serviceKey,
      'mua_atelier_config',
      'id=eq.default&select=*'
    ).catch(() => []);
    const row = existingRows[0] || {};
    const existingIntegrationCfg =
      row.integration_config && typeof row.integration_config === 'object'
        ? (row.integration_config as Record<string, unknown>)
        : {};

    await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
      {
        id: 'default',
        profile: row.profile && typeof row.profile === 'object' ? row.profile : {},
        homepage_config:
          row.homepage_config && typeof row.homepage_config === 'object' ? row.homepage_config : {},
        integration_config: {
          ...existingIntegrationCfg,
          ...next,
        },
        updated_at: new Date().toISOString(),
      },
    ]);
  }

  return readIntegrationConfig();
}

export function getEnvDiagnostics() {
  return {
    hasFonnteToken: Boolean(process.env.FONNTE_API_TOKEN?.trim()),
    hasSupabaseUrl: Boolean(process.env.SUPABASE_URL?.trim()),
    hasSupabaseAnonKey: Boolean(process.env.SUPABASE_ANON_KEY?.trim()),
    hasSupabaseServiceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    hasR2AccountId: Boolean(process.env.R2_ACCOUNT_ID?.trim()),
    hasR2BucketName: Boolean(process.env.R2_BUCKET_NAME?.trim()),
    hasR2PublicDomain: Boolean(process.env.R2_PUBLIC_DOMAIN?.trim()),
    hasR2AccessKeyId: Boolean(process.env.R2_ACCESS_KEY_ID?.trim()),
    hasR2SecretAccessKey: Boolean(process.env.R2_SECRET_ACCESS_KEY?.trim()),
  };
}

// --- SECURITY VALIDATORS (SSRF & PATH CONFINEMENT) ---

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

export function validateSafeHttpsUrl(rawUrl: string): string | null {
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

export function sanitizeSafeDisplayUrl(
  rawUrl: unknown,
  options?: { allowPdfDataUrl?: boolean }
): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  if (/^\/api\/media\/r2\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(trimmed) && !trimmed.includes('..')) {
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

export function validateR2AccountId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(trimmed)) return null;
  return trimmed;
}

export function validateR2BucketName(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeFolder(folder: unknown): string {
  const f = String(folder || 'misc').trim().toLowerCase();
  return ALLOWED_MEDIA_FOLDERS.has(f) ? f : 'misc';
}

export function getAllowedMimeExtension(contentType: string): string | null {
  const clean = contentType.split(';')[0].trim().toLowerCase();
  return ALLOWED_MIME_EXT[clean] || null;
}

export function getAllowedPublicMimeExtension(contentType: string): string | null {
  const clean = contentType.split(';')[0].trim().toLowerCase();
  return ALLOWED_PUBLIC_MIME_EXT[clean] || null;
}

export function isValidWebpBinary(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 12) return false;
  // RIFF (bytes 0..3) + WEBP (bytes 8..11)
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

// --- CLOUDFLARE R2 AWS SIGV4 CLIENT ---

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export interface R2SignedRequestParams {
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  accountId: string;
  bucketName: string;
  objectKey?: string;
  queryParams?: Record<string, string>;
  accessKeyId: string;
  secretAccessKey: string;
  contentType?: string;
  bodyBuffer?: Buffer;
}

export async function executeR2Request(params: R2SignedRequestParams): Promise<{
  status: number;
  ok: boolean;
  bodyText: string;
  bodyBuffer: Buffer;
  contentType: string;
}> {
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
  const payload = params.bodyBuffer || Buffer.alloc(0);
  const payloadHash = sha256Hex(payload);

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
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, 'auto');
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign)
    .digest('hex');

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
    body: params.method === 'PUT' ? new Uint8Array(payload) : undefined,
  });

  const arrayBuf = await response.arrayBuffer();
  const resBuf = Buffer.from(arrayBuf);
  return {
    status: response.status,
    ok: response.ok,
    bodyText: resBuf.toString('utf8'),
    bodyBuffer: resBuf,
    contentType: response.headers.get('content-type') || 'application/octet-stream',
  };
}

export function buildPublicMediaUrl(
  r2PublicDomain: string,
  objectKey: string
): string {
  const safeDomain = validateSafeHttpsUrl(r2PublicDomain);
  if (safeDomain) {
    return `${safeDomain}/${objectKey}`;
  }
  return `/api/media/r2/${objectKey}`;
}

// --- SUPABASE POSTGREST HELPERS ---

export const SUPABASE_REQUIRED_TABLES = [
  'mua_packages',
  'mua_bookings',
  'mua_portfolio',
  'mua_reviews',
  'mua_schedule_blocks',
  'mua_cash_accounts',
  'mua_payment_transactions',
  'mua_atelier_config',
  'mua_users',
];

function getSupabaseHeaders(apiKey: string, prefer?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: apiKey,
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (prefer) {
    headers.Prefer = prefer;
  }
  return headers;
}

export async function selectSupabaseTable(
  safeUrl: string,
  apiKey: string,
  table: string,
  query = 'select=*'
): Promise<Array<Record<string, unknown>>> {
  const res = await fetch(`${safeUrl}/rest/v1/${table}?${query}`, {
    method: 'GET',
    headers: getSupabaseHeaders(apiKey),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal baca ${table} (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }
  const json = await res.json();
  return Array.isArray(json) ? (json as Array<Record<string, unknown>>) : [];
}

export async function upsertSupabaseRows(
  safeUrl: string,
  apiKey: string,
  table: string,
  rows: Array<Record<string, unknown>>,
  conflictCol = 'id'
): Promise<void> {
  if (rows.length === 0) return;
  const res = await fetch(
    `${safeUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictCol)}`,
    {
      method: 'POST',
      headers: getSupabaseHeaders(apiKey, 'resolution=merge-duplicates'),
      body: JSON.stringify(rows),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal upsert ${table} (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }
}

export async function deleteSupabaseByCol(
  safeUrl: string,
  apiKey: string,
  table: string,
  col: string,
  val: string
): Promise<void> {
  const res = await fetch(
    `${safeUrl}/rest/v1/${table}?${encodeURIComponent(col)}=eq.${encodeURIComponent(val)}`,
    {
      method: 'DELETE',
      headers: getSupabaseHeaders(apiKey),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal hapus ${table} (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }
}

export async function testSupabaseTables(
  safeSupabaseUrl: string,
  apiKey: string
): Promise<{
  success: boolean;
  message: string;
  tables: Array<{ table: string; exists: boolean; error?: string }>;
}> {
  const results = await Promise.all(
    SUPABASE_REQUIRED_TABLES.map(async (table) => {
      try {
        const res = await fetch(`${safeSupabaseUrl}/rest/v1/${table}?select=*&limit=1`, {
          method: 'GET',
          headers: getSupabaseHeaders(apiKey),
        });
        if (res.ok) {
          return { table, exists: true };
        }
        const text = await res.text();
        return {
          table,
          exists: false,
          error: `HTTP ${res.status}: ${text.slice(0, 120)}`,
        };
      } catch (err: unknown) {
        return {
          table,
          exists: false,
          error: err instanceof Error ? err.message : 'Request failed',
        };
      }
    })
  );

  const missing = results.filter((r) => !r.exists);
  if (missing.length === 0) {
    return {
      success: true,
      message: `Koneksi Supabase aktif dan seluruh ${results.length} tabel database siap digunakan.`,
      tables: results,
    };
  }

  return {
    success: false,
    message: `Koneksi ke Supabase berhasil, namun ${missing.length} tabel belum dibuat atau belum memiliki akses (${missing
      .map((m) => m.table)
      .join(', ')}). Salin & jalankan Script SQL Schema di SQL Editor Supabase.`,
    tables: results,
  };
}

// Snake_case <-> CamelCase Mappers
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
    serviceDivision: (row.service_division as string | undefined) || 'makeup',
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
] as const;

export function mapBookingToRow(b: Record<string, unknown>) {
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

export function mapRowToBooking(row: Record<string, unknown>) {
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

export function mapReviewToRow(rev: Record<string, unknown>) {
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

export function mapRowToReview(row: Record<string, unknown>) {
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

export function mapRowToCashAccount(row: Record<string, unknown>) {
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

export async function syncSupabaseTable(
  safeUrl: string,
  apiKey: string,
  table: string,
  rows: Array<Record<string, unknown>>,
  conflictCol = 'id'
): Promise<void> {
  if (rows.length > 0) {
    await upsertSupabaseRows(safeUrl, apiKey, table, rows, conflictCol);
  }

  // Reconcile deletions: remove rows from Supabase that no longer exist in payload
  const existingRows = await selectSupabaseTable(
    safeUrl,
    apiKey,
    table,
    `select=${encodeURIComponent(conflictCol)}`
  );
  const keepKeys = new Set(rows.map((r) => String(r[conflictCol] ?? '')));
  const staleKeys = existingRows
    .map((r) => String(r[conflictCol] ?? ''))
    .filter((k) => k && !keepKeys.has(k));

  for (let i = 0; i < staleKeys.length; i += 50) {
    const chunk = staleKeys.slice(i, i + 50);
    const inList = chunk
      .map((k) => encodeURIComponent(`"${k.replace(/"/g, '\\"')}"`))
      .join(',');
    const delRes = await fetch(
      `${safeUrl}/rest/v1/${table}?${encodeURIComponent(conflictCol)}=in.(${inList})`,
      {
        method: 'DELETE',
        headers: getSupabaseHeaders(apiKey),
      }
    );
    if (!delRes.ok) {
      const errText = await delRes.text();
      throw new Error(
        `Gagal sinkronisasi hapus ${table} (HTTP ${delRes.status}): ${errText.slice(0, 180)}`
      );
    }
  }
}

export async function pushStoreToSupabase(
  safeUrl: string,
  apiKey: string,
  payload: AtelierDbPayload
): Promise<{ counts: Record<string, number> }> {
  const counts: Record<string, number> = {};

  if (Array.isArray(payload.packages)) {
    const rows = payload.packages.map((p) => mapPackageToRow(p as Record<string, unknown>));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_packages', rows);
    counts.packages = rows.length;
  }
  if (Array.isArray(payload.bookings)) {
    const rows = payload.bookings.map((b) => mapBookingToRow(b as Record<string, unknown>));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_bookings', rows);
    counts.bookings = rows.length;
  }
  if (Array.isArray(payload.portfolio)) {
    const rows = payload.portfolio.map((p) => mapPortfolioToRow(p as Record<string, unknown>));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_portfolio', rows);
    counts.portfolio = rows.length;
  }
  if (Array.isArray(payload.reviews)) {
    const rows = payload.reviews.map((r) => mapReviewToRow(r as Record<string, unknown>));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_reviews', rows);
    counts.reviews = rows.length;
  }
  if (Array.isArray(payload.schedule)) {
    const rows = payload.schedule.map((s) => mapScheduleToRow(s as Record<string, unknown>));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_schedule_blocks', rows, 'date');
    counts.schedule = rows.length;
  }
  if (Array.isArray(payload.cashAccounts)) {
    const rows = payload.cashAccounts.map((a) => mapCashAccountToRow(a as Record<string, unknown>));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_cash_accounts', rows);
    counts.cashAccounts = rows.length;
  }
  if (Array.isArray(payload.paymentTransactions)) {
    const rows = payload.paymentTransactions.map((t) => mapTxToRow(t as Record<string, unknown>));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_payment_transactions', rows);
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
    const existingRows = await selectSupabaseTable(
      safeUrl,
      apiKey,
      'mua_atelier_config',
      'id=eq.default&select=*'
    ).catch(() => []);
    const row = existingRows[0] || {};
    const existingIntegrationCfg =
      row.integration_config && typeof row.integration_config === 'object'
        ? (row.integration_config as Record<string, unknown>)
        : {};
    const existingMeta =
      existingIntegrationCfg.catalogMeta && typeof existingIntegrationCfg.catalogMeta === 'object'
        ? (existingIntegrationCfg.catalogMeta as Record<string, unknown>)
        : {};

    const effectiveProfile =
      payload.profile ||
      (row.profile && typeof row.profile === 'object' ? row.profile : {});
    const effectiveHomepage =
      payload.homepageConfig ||
      (row.homepage_config && typeof row.homepage_config === 'object'
        ? row.homepage_config
        : {});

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

    await upsertSupabaseRows(safeUrl, apiKey, 'mua_atelier_config', [
      {
        id: 'default',
        profile: effectiveProfile,
        homepage_config: effectiveHomepage,
        integration_config: {
          ...existingIntegrationCfg,
          catalogMeta: nextCatalogMeta,
        },
        updated_at: new Date().toISOString(),
      },
    ]);
    counts.config = 1;
  }

  return { counts };
}

export async function pullStoreFromSupabase(
  safeUrl: string,
  apiKey: string
): Promise<AtelierDbPayload> {
  const [
    pkgRows,
    bookingRows,
    portRows,
    reviewRows,
    scheduleRows,
    cashRows,
    txRows,
    configRows,
  ] = await Promise.all([
    selectSupabaseTable(safeUrl, apiKey, 'mua_packages'),
    selectSupabaseTable(safeUrl, apiKey, 'mua_bookings'),
    selectSupabaseTable(safeUrl, apiKey, 'mua_portfolio'),
    selectSupabaseTable(safeUrl, apiKey, 'mua_reviews'),
    selectSupabaseTable(safeUrl, apiKey, 'mua_schedule_blocks'),
    selectSupabaseTable(safeUrl, apiKey, 'mua_cash_accounts'),
    selectSupabaseTable(safeUrl, apiKey, 'mua_payment_transactions'),
    selectSupabaseTable(safeUrl, apiKey, 'mua_atelier_config'),
  ]);

  const configRow = configRows.find((r) => r.id === 'default') || configRows[0];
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
      configRow?.profile &&
      typeof configRow.profile === 'object' &&
      Object.keys(configRow.profile as Record<string, unknown>).length > 0
        ? (configRow.profile as Record<string, unknown>)
        : undefined,
    homepageConfig:
      configRow?.homepage_config &&
      typeof configRow.homepage_config === 'object' &&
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

// --- FONNTE WHATSAPP SERVER PROXY HELPERS ---

export function normalizeServerPhone(phone: string): string {
  let cleaned = String(phone || '').replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1);
  } else if (cleaned.startsWith('8')) {
    cleaned = '62' + cleaned;
  }
  return cleaned;
}

export async function testFonnteServerDevice(): Promise<{
  status: boolean;
  message: string;
  device?: string;
}> {
  const token = process.env.FONNTE_API_TOKEN?.trim() || '';
  if (!token) {
    return {
      status: false,
      message:
        'FONNTE_API_TOKEN belum diatur di Environment / Secrets server. Tambahkan FONNTE_API_TOKEN pada panel Secrets agar token tetap aman di server.',
    };
  }

  try {
    const res = await fetch('https://api.fonnte.com/device', {
      method: 'POST',
      headers: { Authorization: token },
    });
    const data = await res.json();
    if (data?.status) {
      return {
        status: true,
        message: `Terhubung dengan WhatsApp: ${data.device || 'WhatsApp Device Aktif'} (Paket: ${data.package || 'Aktif'})`,
        device: data.device,
      };
    }
    return {
      status: false,
      message:
        data?.reason ||
        data?.message ||
        'Token Fonnte tidak valid atau perangkat WhatsApp belum scan QR.',
    };
  } catch {
    return {
      status: false,
      message: 'Gagal menghubungi server Fonnte.',
    };
  }
}

export async function sendFonnteServerMessage(
  targetPhone: string,
  message: string
): Promise<{ status: boolean; message?: string; id?: string[] }> {
  const token = process.env.FONNTE_API_TOKEN?.trim() || '';
  if (!token) {
    return {
      status: false,
      message:
        'FONNTE_API_TOKEN belum diset di server Secrets. Gunakan tombol WhatsApp Langsung.',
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
    const data = await res.json();
    return {
      status: Boolean(data?.status),
      message:
        data?.message ||
        (data?.status
          ? 'Pesan berhasil dikirim melalui Fonnte Server Gateway.'
          : 'Gagal mengirim pesan melalui Fonnte.'),
      id: data?.id,
    };
  } catch (err: unknown) {
    return {
      status: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi Fonnte.',
    };
  }
}
