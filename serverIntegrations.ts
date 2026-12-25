import crypto from 'crypto';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  MESSAGE_TEMPLATE_DEFINITIONS,
} from './src/lib/messageTemplates.ts';
import {
  DEFAULT_GLOBAL_DOCUMENT_TEMPLATES,
  sanitizeGlobalDocumentTemplatesConfig,
  sanitizeTenantDocumentTemplatesOverride,
} from './src/lib/documentTemplates.ts';
import { sanitizeChangelogEntries } from './src/data/changelogData.ts';
import type {
  ChangelogEntry,
  GlobalDocumentTemplatesConfig,
  MessageTemplateKey,
  MessageTemplatesMap,
  PlatformSeoConfig,
  TenantDocumentTemplatesOverride,
} from './src/types/mua.ts';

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
  documentTemplatesOverride: TenantDocumentTemplatesOverride;
  changelogs: ChangelogEntry[];
  hasTenantFonnteToken: boolean;
  tenantFonnteTokenMasked: string;
  hasProviderFonnteToken: boolean;
  fonnteTokenSource: 'tenant' | 'provider' | 'none';
}

export interface IntegrationConfigWritePatch {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseSyncEnabled?: boolean;
  r2AccountId?: string;
  r2BucketName?: string;
  r2PublicDomain?: string;
  autoSendConfirmation?: boolean;
  autoSendReminderH3?: boolean;
  autoSendReminderH1?: boolean;
  messageTemplates?: Partial<MessageTemplatesMap>;
  documentTemplatesOverride?: TenantDocumentTemplatesOverride;
  changelogs?: ChangelogEntry[];
  fonnteToken?: string;
  clearFonnteToken?: boolean;
}

export interface TenantServerRecord {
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

export const PRIMARY_PLATFORM_DOMAIN = 'aura.zyvora.my.id';

export const DEFAULT_TENANT_RECORD: TenantServerRecord = {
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

// Runtime memory cache for integration UI settings only when env vars are not yet connected to Supabase
const runtimeIntegrationOverlayByTenant = new Map<
  string,
  Partial<IntegrationRuntimeConfig> & { fonnteToken?: string }
>();

function maskSecretToken(token: string): string {
  const clean = token.trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••••';
  return `••••••${clean.slice(-4)}`;
}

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
  addons?: unknown[];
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
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export function sanitizeTenantId(raw: unknown): string {
  const cleaned = String(raw || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return cleaned || 'default';
}

export function normalizeTenantCode(raw: unknown): string {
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

export function getNextAvailableTenantCode(usedCodes: Iterable<string>): string {
  const used = new Set<string>();
  for (const c of usedCodes) {
    const norm = normalizeTenantCode(c);
    if (norm) used.add(norm);
  }
  used.add('01');
  let n = 2;
  while (used.has(String(n).padStart(2, '0'))) {
    n += 1;
  }
  return String(n).padStart(2, '0');
}

const runtimeTenantCodes = new Map<string, string>();

export async function readTenantCodesMap(): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (rawRecord.tenantCodes && typeof rawRecord.tenantCodes === 'object') {
    for (const [k, v] of Object.entries(rawRecord.tenantCodes as Record<string, unknown>)) {
      const norm = normalizeTenantCode(v);
      if (norm) map[sanitizeTenantId(k)] = norm;
    }
  }
  for (const [k, v] of runtimeTenantCodes.entries()) {
    const norm = normalizeTenantCode(v);
    if (norm) map[k] = norm;
  }
  return map;
}

export async function writeTenantCode(tenantId: string, rawCode: string): Promise<string> {
  const tid = sanitizeTenantId(tenantId);
  const normCode = normalizeTenantCode(rawCode) || (tid === 'default' ? '01' : '');
  if (!normCode) {
    throw new Error('Kode tenant tidak valid.');
  }
  runtimeTenantCodes.set(tid, normCode);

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
    const currentCodes =
      existingIntegrationCfg.tenantCodes && typeof existingIntegrationCfg.tenantCodes === 'object'
        ? (existingIntegrationCfg.tenantCodes as Record<string, unknown>)
        : {};

    await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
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

export function normalizeDomainHost(raw: string): string {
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

export function normalizeDomainsList(raw: unknown): string[] {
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

export function getSupabaseCreds(): { url: string; serviceKey: string } | null {
  const defaultOverlay = runtimeIntegrationOverlayByTenant.get('default') || {};
  const rawUrl = String(process.env.SUPABASE_URL || defaultOverlay.supabaseUrl || '').trim();
  const safeUrl = validateSafeHttpsUrl(rawUrl);
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!safeUrl || !serviceKey) return null;
  return { url: safeUrl, serviceKey };
}

export function clearTenantRuntimeOverlay(tenantId: string): void {
  const tid = sanitizeTenantId(tenantId);
  runtimeIntegrationOverlayByTenant.delete(tid);
}

async function readRawIntegrationState(tenantId = 'default'): Promise<{
  saved: Partial<IntegrationRuntimeConfig> & { fonnteToken?: string };
}> {
  const tid = sanitizeTenantId(tenantId);
  const tenantOverlay = runtimeIntegrationOverlayByTenant.get(tid) || {};
  let saved: Partial<IntegrationRuntimeConfig> & { fonnteToken?: string } = {
    ...tenantOverlay,
  };
  const creds = getSupabaseCreds();

  if (creds) {
    try {
      const rows = await selectSupabaseTable(
        creds.url,
        creds.serviceKey,
        'mua_atelier_config',
        `id=eq.${encodeURIComponent(tid)}&select=*`
      );
      const rawCfg = rows[0]?.integration_config;
      if (rawCfg && typeof rawCfg === 'object') {
        saved = {
          ...saved,
          ...(rawCfg as Partial<IntegrationRuntimeConfig> & { fonnteToken?: string }),
        };
      }
    } catch {
      // Keep env + runtime overlay if table not yet created
    }
  }

  return { saved };
}

export function normalizeFonnteToken(raw: unknown): string {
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

async function parseFonnteResponse(res: Response): Promise<Record<string, unknown>> {
  const rawText = await res.text().catch(() => '');
  if (!rawText) return {};
  try {
    const parsed = JSON.parse(rawText);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return { reason: `Respons server Fonnte tidak valid (HTTP ${res.status}).` };
  }
}

export async function resolveEffectiveFonnteToken(tenantId = 'default'): Promise<{
  token: string;
  source: 'tenant' | 'provider' | 'none';
}> {
  const { saved } = await readRawIntegrationState(tenantId);
  const tenantToken = normalizeFonnteToken(saved.fonnteToken);
  if (tenantToken) {
    return { token: tenantToken, source: 'tenant' };
  }
  const providerToken = normalizeFonnteToken(process.env.FONNTE_API_TOKEN);
  if (providerToken) {
    return { token: providerToken, source: 'provider' };
  }
  return { token: '', source: 'none' };
}

export async function readIntegrationConfig(
  tenantId = 'default'
): Promise<IntegrationRuntimeConfig> {
  const tid = sanitizeTenantId(tenantId);
  const { saved } = await readRawIntegrationState(tid);

  const templates = sanitizeMessageTemplatesMap(saved.messageTemplates, {
    autoSendConfirmation: saved.autoSendConfirmation,
    autoSendReminderH3: saved.autoSendReminderH3,
    autoSendReminderH1: saved.autoSendReminderH1,
  });

  const rawTenantToken = typeof saved.fonnteToken === 'string' ? saved.fonnteToken.trim() : '';
  const hasProviderFonnteToken = Boolean(process.env.FONNTE_API_TOKEN?.trim());
  const fonnteTokenSource: 'tenant' | 'provider' | 'none' = rawTenantToken
    ? 'tenant'
    : hasProviderFonnteToken
    ? 'provider'
    : 'none';

  return {
    supabaseUrl: String(process.env.SUPABASE_URL || saved.supabaseUrl || '').trim(),
    supabaseAnonKey: String(process.env.SUPABASE_ANON_KEY || saved.supabaseAnonKey || '').trim(),
    supabaseSyncEnabled:
      saved.supabaseSyncEnabled !== undefined
        ? Boolean(saved.supabaseSyncEnabled)
        : Boolean(getSupabaseCreds()),
    r2AccountId: String(process.env.R2_ACCOUNT_ID || saved.r2AccountId || '').trim(),
    r2BucketName: String(process.env.R2_BUCKET_NAME || saved.r2BucketName || '').trim(),
    r2PublicDomain: String(process.env.R2_PUBLIC_DOMAIN || saved.r2PublicDomain || '').trim(),
    autoSendConfirmation: saved.autoSendConfirmation ?? templates.order_created.enabled,
    autoSendReminderH3: saved.autoSendReminderH3 ?? templates.reminder_h3.enabled,
    autoSendReminderH1: saved.autoSendReminderH1 ?? templates.reminder_h1.enabled,
    messageTemplates: templates,
    documentTemplatesOverride: sanitizeTenantDocumentTemplatesOverride(
      saved.documentTemplatesOverride
    ),
    changelogs: sanitizeChangelogEntries(saved.changelogs),
    hasTenantFonnteToken: Boolean(rawTenantToken),
    tenantFonnteTokenMasked: maskSecretToken(rawTenantToken),
    hasProviderFonnteToken,
    fonnteTokenSource,
  };
}

export async function writeIntegrationConfig(
  patch: IntegrationConfigWritePatch,
  tenantId = 'default'
): Promise<IntegrationRuntimeConfig> {
  const tid = sanitizeTenantId(tenantId);
  const current = await readIntegrationConfig(tid);
  const { saved: currentRaw } = await readRawIntegrationState(tid);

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
    r2BucketName: patch.r2BucketName !== undefined ? patch.r2BucketName.trim() : current.r2BucketName,
    r2PublicDomain:
      patch.r2PublicDomain !== undefined ? patch.r2PublicDomain.trim() : current.r2PublicDomain,
    autoSendConfirmation: finalAutoConfirm,
    autoSendReminderH3: finalAutoH3,
    autoSendReminderH1: finalAutoH1,
    messageTemplates: mergedTemplates,
    documentTemplatesOverride:
      patch.documentTemplatesOverride !== undefined
        ? {
            ...sanitizeTenantDocumentTemplatesOverride(patch.documentTemplatesOverride),
            updatedAt: new Date().toISOString(),
          }
        : current.documentTemplatesOverride,
    changelogs:
      patch.changelogs !== undefined
        ? sanitizeChangelogEntries(patch.changelogs)
        : sanitizeChangelogEntries(current.changelogs),
    fonnteToken: nextFonnteToken,
  };

  runtimeIntegrationOverlayByTenant.set(
    tid,
    nextPersisted as Partial<IntegrationRuntimeConfig> & { fonnteToken?: string }
  );

  const creds = getSupabaseCreds();
  if (creds) {
    const existingRows = await selectSupabaseTable(
      creds.url,
      creds.serviceKey,
      'mua_atelier_config',
      `id=eq.${encodeURIComponent(tid)}&select=*`
    ).catch(() => []);
    const row = existingRows[0] || {};
    const existingIntegrationCfg =
      row.integration_config && typeof row.integration_config === 'object'
        ? (row.integration_config as Record<string, unknown>)
        : {};

    await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
      {
        id: tid,
        tenant_id: tid,
        profile: row.profile && typeof row.profile === 'object' ? row.profile : {},
        homepage_config:
          row.homepage_config && typeof row.homepage_config === 'object' ? row.homepage_config : {},
        integration_config: {
          ...existingIntegrationCfg,
          ...nextPersisted,
        },
        updated_at: new Date().toISOString(),
      },
    ]);
  }

  return readIntegrationConfig(tid);
}

export async function getEnvDiagnostics(tenantId = 'default') {
  const { token, source } = await resolveEffectiveFonnteToken(tenantId);
  const providerToken = normalizeFonnteToken(process.env.FONNTE_API_TOKEN);
  return {
    hasFonnteToken: Boolean(token),
    hasProviderFonnteToken: Boolean(providerToken),
    providerFonnteTokenMasked: maskSecretToken(providerToken),
    fonnteTokenSource: source,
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

export function isValidImageBinary(bytes: Uint8Array, contentType: string): boolean {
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
  'mua_tenants',
  'mua_password_resets',
];

export function mapTenantRowToRecord(row: Record<string, unknown>): TenantServerRecord {
  const rowCode = row.tenant_code ? normalizeTenantCode(row.tenant_code) || undefined : undefined;
  return {
    id: sanitizeTenantId(row.id),
    tenantCode: rowCode,
    slug: sanitizeTenantId(row.slug || row.id),
    name: String(row.name || 'Mitra Bisnis').trim(),
    domains: normalizeDomainsList(row.domains),
    primaryDomain: row.primary_domain ? normalizeDomainHost(String(row.primary_domain)) || undefined : undefined,
    status: row.status === 'suspended' ? 'suspended' : 'active',
    plan: String(row.plan || 'pro').trim(),
    ownerEmail: row.owner_email ? String(row.owner_email).trim() : undefined,
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function mapTenantRecordToRow(t: TenantServerRecord): Record<string, unknown> {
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

function attachDeterministicTenantCodes(
  tenants: TenantServerRecord[],
  storedCodes: Record<string, string>
): TenantServerRecord[] {
  const used = new Set<string>();
  const resolved = new Map<string, string>();

  // Pass 1: assign explicit codes & default '01'
  for (const t of tenants) {
    const explicit = normalizeTenantCode(storedCodes[t.id] || t.tenantCode || '');
    if (explicit && !used.has(explicit)) {
      used.add(explicit);
      resolved.set(t.id, explicit);
    } else if (t.id === 'default' && !used.has('01')) {
      used.add('01');
      resolved.set(t.id, '01');
    }
  }

  // Pass 2: auto-assign sequential codes to remaining tenants without one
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

export async function listTenantsFromDb(): Promise<TenantServerRecord[]> {
  const creds = getSupabaseCreds();
  const storedCodes = await readTenantCodesMap().catch(() => ({} as Record<string, string>));
  if (!creds) {
    return attachDeterministicTenantCodes([DEFAULT_TENANT_RECORD], storedCodes);
  }
  try {
    const rows = await selectSupabaseTable(
      creds.url,
      creds.serviceKey,
      'mua_tenants',
      'select=*&order=created_at.asc'
    );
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
    return attachDeterministicTenantCodes(withDefault, storedCodes);
  } catch {
    return attachDeterministicTenantCodes([DEFAULT_TENANT_RECORD], storedCodes);
  }
}

export type TenantMatchKind =
  | 'exact_id'
  | 'exact_slug'
  | 'exact_domain'
  | 'subdomain'
  | 'platform_default'
  | 'unknown_slug'
  | 'unregistered';

export interface TenantMatchResult {
  tenant: TenantServerRecord;
  isRegistered: boolean;
  isUnknownSlug: boolean;
  matchKind: TenantMatchKind;
}

export function isTrustedPlatformHost(rawHost: string): boolean {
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
  const appUrlRaw = String(process.env.APP_URL || '').trim();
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

export async function resolveTenantMatchByRequest(params: {
  host?: string;
  slugOverride?: string;
  tenantIdOverride?: string;
}): Promise<TenantMatchResult> {
  const tenants = await listTenantsFromDb();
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
  if (rawHost && rawHost !== 'localhost' && !rawHost.startsWith('127.0.0.1') && rawHost !== '[::1]' && rawHost !== '::1') {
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

    // Subdomain matching only for custom/platform domains (skip *.run.app / *.pages.dev preview hosts)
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

  if (isTrustedPlatformHost(rawHost)) {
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

export async function resolveTenantByRequest(params: {
  host?: string;
  slugOverride?: string;
  tenantIdOverride?: string;
}): Promise<TenantServerRecord> {
  const result = await resolveTenantMatchByRequest(params);
  return result.tenant;
}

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
    serviceDivision: (row.service_division as string | undefined) || 'makeup',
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

export function mapBookingToRow(b: Record<string, unknown>, tenantId = 'default') {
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

export function mapReviewToRow(rev: Record<string, unknown>, tenantId = 'default') {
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

export function mapRowToCashAccount(row: Record<string, unknown>) {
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
  if (tx.receiptUrl) meta.receiptUrl = sanitizeSafeDisplayUrl(tx.receiptUrl);
  if (tx.senderName) meta.senderName = String(tx.senderName).trim().slice(0, 120);
  if (tx.submittedBy === 'client' || tx.submittedBy === 'admin') meta.submittedBy = tx.submittedBy;
  if (tx.verifiedBy) meta.verifiedBy = String(tx.verifiedBy).trim().slice(0, 120);
  if (tx.verifiedAt) meta.verifiedAt = String(tx.verifiedAt).trim().slice(0, 60);
  if (tx.rejectionReason) meta.rejectionReason = String(tx.rejectionReason).trim().slice(0, 300);

  if (Object.keys(meta).length === 0) {
    return baseNotes || null;
  }
  return `${baseNotes}${TX_META_PREFIX}${JSON.stringify(meta)}${TX_META_SUFFIX}`;
}

function decodeTxNotesWithMeta(rawNotes: unknown): {
  notes?: string;
  meta: Record<string, unknown>;
} {
  if (typeof rawNotes !== 'string' || !rawNotes) {
    return { notes: undefined, meta: {} };
  }
  const idx = rawNotes.indexOf('<!--TX_META:');
  if (idx === -1) {
    return { notes: rawNotes || undefined, meta: {} };
  }
  const endIdx = rawNotes.indexOf(TX_META_SUFFIX, idx);
  const cleanNotes = rawNotes.slice(0, idx).trim();
  let meta: Record<string, unknown> = {};
  if (endIdx !== -1) {
    const jsonStr = rawNotes.slice(idx + '<!--TX_META:'.length, endIdx);
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
  }
  return { notes: cleanNotes || undefined, meta };
}

export function mapTxToRow(tx: Record<string, unknown>, tenantId = 'default') {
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

export function mapRowToTx(row: Record<string, unknown>) {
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
    receiptUrl: sanitizeSafeDisplayUrl(meta.receiptUrl),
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

export async function syncSupabaseTable(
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
        const foreignRows = await selectSupabaseTable(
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
      await upsertSupabaseRows(safeUrl, apiKey, table, rows, conflictCol);
    } catch (err) {
      if (conflictCol.includes(',') && keyCol !== conflictCol) {
        await upsertSupabaseRows(safeUrl, apiKey, table, rows, keyCol);
      } else {
        throw err;
      }
    }
  }

  // Reconcile deletions strictly within the target tenantId
  const existingRows = await selectSupabaseTable(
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
  payload: AtelierDbPayload,
  tenantId = 'default'
): Promise<{ counts: Record<string, number> }> {
  const tid = sanitizeTenantId(tenantId);
  const counts: Record<string, number> = {};

  if (Array.isArray(payload.packages)) {
    const rows = payload.packages.map((p) => mapPackageToRow(p as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_packages', rows, 'id', tid);
    counts.packages = rows.length;
  }
  if (Array.isArray(payload.bookings)) {
    const rows = payload.bookings.map((b) => mapBookingToRow(b as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_bookings', rows, 'id', tid);
    counts.bookings = rows.length;
  }
  if (Array.isArray(payload.portfolio)) {
    const rows = payload.portfolio.map((p) => mapPortfolioToRow(p as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_portfolio', rows, 'id', tid);
    counts.portfolio = rows.length;
  }
  if (Array.isArray(payload.reviews)) {
    const rows = payload.reviews.map((r) => mapReviewToRow(r as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_reviews', rows, 'id', tid);
    counts.reviews = rows.length;
  }
  if (Array.isArray(payload.schedule)) {
    const rows = payload.schedule.map((s) => mapScheduleToRow(s as Record<string, unknown>, tid));
    await syncSupabaseTable(safeUrl, apiKey, 'mua_schedule_blocks', rows, 'tenant_id,date', tid, 'date');
    counts.schedule = rows.length;
  }
  if (Array.isArray(payload.cashAccounts)) {
    const rows = payload.cashAccounts.map((a) =>
      mapCashAccountToRow(a as Record<string, unknown>, tid)
    );
    await syncSupabaseTable(safeUrl, apiKey, 'mua_cash_accounts', rows, 'id', tid);
    counts.cashAccounts = rows.length;
  }
  if (Array.isArray(payload.paymentTransactions)) {
    const rows = payload.paymentTransactions.map((t) =>
      mapTxToRow(t as Record<string, unknown>, tid)
    );
    await syncSupabaseTable(safeUrl, apiKey, 'mua_payment_transactions', rows, 'id', tid);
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
    const existingRows = await selectSupabaseTable(
      safeUrl,
      apiKey,
      'mua_atelier_config',
      `id=eq.${encodeURIComponent(tid)}&select=*`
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
    if (Array.isArray(payload.addons)) {
      nextCatalogMeta.addons = payload.addons;
    }
    if (Array.isArray(payload.expenses)) {
      nextCatalogMeta.expenses = payload.expenses;
      counts.expenses = payload.expenses.length;
    }

    await upsertSupabaseRows(safeUrl, apiKey, 'mua_atelier_config', [
      {
        id: tid,
        tenant_id: tid,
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
  apiKey: string,
  tenantId = 'default'
): Promise<AtelierDbPayload> {
  const tid = sanitizeTenantId(tenantId);
  const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;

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
    selectSupabaseTable(safeUrl, apiKey, 'mua_packages', tenantFilter),
    selectSupabaseTable(safeUrl, apiKey, 'mua_bookings', tenantFilter),
    selectSupabaseTable(safeUrl, apiKey, 'mua_portfolio', tenantFilter),
    selectSupabaseTable(safeUrl, apiKey, 'mua_reviews', tenantFilter),
    selectSupabaseTable(safeUrl, apiKey, 'mua_schedule_blocks', tenantFilter),
    selectSupabaseTable(safeUrl, apiKey, 'mua_cash_accounts', tenantFilter),
    selectSupabaseTable(safeUrl, apiKey, 'mua_payment_transactions', tenantFilter),
    selectSupabaseTable(
      safeUrl,
      apiKey,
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
    addons: Array.isArray(catalogMeta?.addons) ? catalogMeta.addons : [],
    expenses: Array.isArray(catalogMeta?.expenses) ? catalogMeta.expenses : [],
    updatedAt:
      typeof configRow?.updated_at === 'string'
        ? configRow.updated_at
        : new Date().toISOString(),
  };
}

// --- FONNTE WHATSAPP SERVER PROXY HELPERS (PER-TENANT TOKEN WITH PROVIDER FALLBACK) ---

export function normalizeServerPhone(phone: string): string {
  let cleaned = String(phone || '').replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1);
  } else if (cleaned.startsWith('8')) {
    cleaned = '62' + cleaned;
  }
  return cleaned;
}

export async function testFonnteServerDevice(tenantId = 'default'): Promise<{
  status: boolean;
  message: string;
  device?: string;
  source?: 'tenant' | 'provider' | 'none';
}> {
  const { token, source } = await resolveEffectiveFonnteToken(tenantId);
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
    const data = await parseFonnteResponse(res);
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
    return {
      status: false,
      source,
      message: 'Gagal terhubung ke layanan WhatsApp otomatis.',
    };
  }
}

export async function sendFonnteServerMessage(
  targetPhone: string,
  message: string,
  tenantId = 'default'
): Promise<{ status: boolean; message?: string; id?: string[]; source?: 'tenant' | 'provider' | 'none' }> {
  const { token, source } = await resolveEffectiveFonnteToken(tenantId);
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
    const data = await parseFonnteResponse(res);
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

export async function sendFonntePlatformMessage(
  targetPhone: string,
  message: string
): Promise<{ status: boolean; message?: string; id?: string[]; configured: boolean }> {
  const token = normalizeFonnteToken(process.env.FONNTE_API_TOKEN);
  if (!token) {
    return {
      status: false,
      configured: false,
      message: 'Layanan WhatsApp OTP Platform (FONNTE_API_TOKEN) belum dikonfigurasi di server.',
    };
  }

  const normalized = normalizeServerPhone(targetPhone);
  if (normalized.length < 9 || normalized.length > 16) {
    return {
      status: false,
      configured: true,
      message: 'Nomor WhatsApp tujuan tidak valid.',
    };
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
    const data = await parseFonnteResponse(res);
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
      id: Array.isArray(data?.id) ? (data.id as string[]) : undefined,
    };
  } catch (err: unknown) {
    return {
      status: false,
      configured: true,
      message: err instanceof Error ? err.message : 'Gagal terhubung ke layanan WhatsApp OTP Platform.',
    };
  }
}

export interface PlatformServicePlanRecord {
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

export interface TenantSubscriptionMeta {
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

export const DEFAULT_PLATFORM_SERVICES: PlatformServicePlanRecord[] = [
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

let runtimePlatformServices: PlatformServicePlanRecord[] | null = null;
const runtimeTenantSubscriptions = new Map<string, TenantSubscriptionMeta>();

export function sanitizePlatformServicesList(raw: unknown): PlatformServicePlanRecord[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_PLATFORM_SERVICES.map((item) => ({ ...item, features: [...item.features] }));
  }
  const normalized: PlatformServicePlanRecord[] = [];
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
    : DEFAULT_PLATFORM_SERVICES.map((item) => ({ ...item, features: [...item.features] }));
}

export async function readPlatformServices(): Promise<PlatformServicePlanRecord[]> {
  if (runtimePlatformServices) {
    return runtimePlatformServices;
  }
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (Array.isArray(rawRecord.platformServices) && rawRecord.platformServices.length > 0) {
    const parsed = sanitizePlatformServicesList(rawRecord.platformServices);
    runtimePlatformServices = parsed;
    return parsed;
  }
  return DEFAULT_PLATFORM_SERVICES.map((item) => ({ ...item, features: [...item.features] }));
}

export async function writePlatformServices(
  rawServices: unknown
): Promise<PlatformServicePlanRecord[]> {
  const sanitized = sanitizePlatformServicesList(rawServices);
  runtimePlatformServices = sanitized;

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
  }
  return sanitized;
}

export async function readAllTenantSubscriptionMeta(): Promise<
  Record<string, TenantSubscriptionMeta>
> {
  const out: Record<string, TenantSubscriptionMeta> = {};
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (rawRecord.tenantSubscriptions && typeof rawRecord.tenantSubscriptions === 'object') {
    for (const [key, val] of Object.entries(
      rawRecord.tenantSubscriptions as Record<string, unknown>
    )) {
      if (val && typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        const trialEndsAt = obj.trialEndsAt ? String(obj.trialEndsAt) : undefined;
        let subscriptionStatus: TenantSubscriptionMeta['subscriptionStatus'] =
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
  for (const [key, val] of runtimeTenantSubscriptions.entries()) {
    const nextVal = { ...val };
    if (nextVal.subscriptionStatus === 'trial' && nextVal.trialEndsAt) {
      const tEnd = Date.parse(nextVal.trialEndsAt);
      if (Number.isFinite(tEnd) && Date.now() > tEnd) {
        nextVal.subscriptionStatus = 'trial_expired';
      }
    }
    out[key] = nextVal;
  }
  return out;
}

export async function subscribeTenantToService(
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
  subscription: TenantSubscriptionMeta;
}> {
  const tid = sanitizeTenantId(tenantId);
  const services = await readPlatformServices();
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

  const meta: TenantSubscriptionMeta = {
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

  runtimeTenantSubscriptions.set(tid, meta);

  const tenants = await listTenantsFromDb();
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
    const currentSubs =
      existingIntegrationCfg.tenantSubscriptions &&
      typeof existingIntegrationCfg.tenantSubscriptions === 'object'
        ? (existingIntegrationCfg.tenantSubscriptions as Record<string, unknown>)
        : {};

    await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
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

    if (tenants.some((t) => t.id === tid)) {
      await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_tenants', [
        mapTenantRecordToRow(updatedTenant),
      ]);
    }
  }

  return { tenant: updatedTenant, subscription: meta };
}

export interface PlatformBillingConfigRecord {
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

export type ContractVerificationStatusRecord = 'pending_verification' | 'verified' | 'rejected';

export interface SubscriptionContractSignatureRecord {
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
  verificationStatus?: ContractVerificationStatusRecord;
  verifiedAt?: string;
  verifiedBy?: string;
  verificationNotes?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}

export interface SuperAdminContractListItemRecord {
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
  orderStatus?: TenantSubscriptionOrderRecord['status'];
  createdAt?: string;
  contractNumber: string;
  verificationStatus: 'unsigned' | ContractVerificationStatusRecord;
  contractData: SubscriptionContractSignatureRecord;
}

export interface SubscriptionPaymentRecordItem {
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

export interface TenantSubscriptionOrderRecord {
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
  paymentHistory: SubscriptionPaymentRecordItem[];
  contractData?: SubscriptionContractSignatureRecord;
}

const DEFAULT_PLATFORM_BILLING: PlatformBillingConfigRecord = {
  bankName: 'Bank BCA',
  accountNumber: '8800123456',
  accountHolder: 'PT Aura Atelier Platform',
  qrisNote: 'Scan QRIS resmi Aura Atelier Platform atau transfer ke rekening tujuan dan cantumkan Kode Invoice pada berita transfer.',
  whatsappContact: '6281234567890',
  dpPercentage: 30,
  trialDays: 3,
  providerName: 'MEDIA CREATIVE DIGITAL',
  providerTagline: 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT',
};

let runtimePlatformBilling: PlatformBillingConfigRecord | null = null;
let runtimeSubscriptionOrders: TenantSubscriptionOrderRecord[] | null = null;
const runtimeTenantContracts = new Map<string, SubscriptionContractSignatureRecord>();

function sanitizeSignatureUrl(raw: unknown): string | undefined {
  const safe = sanitizeSafeDisplayUrl(raw);
  if (!safe) return undefined;
  if (safe.length > 350000) return undefined;
  return safe;
}

function sanitizeContractRecord(
  raw: unknown
): SubscriptionContractSignatureRecord | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const ownerName = String(obj.ownerName || '').trim().slice(0, 120);
  const businessName = String(obj.businessName || '').trim().slice(0, 120);
  if (!ownerName && !businessName && !obj.clientSignatureDataUrl && !obj.providerSignatureDataUrl) {
    return undefined;
  }
  const rawVerStatus = String(obj.verificationStatus || '');
  const clientSignatureDataUrl = sanitizeSignatureUrl(obj.clientSignatureDataUrl);
  const verificationStatus: ContractVerificationStatusRecord | undefined =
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
    providerSignatureDataUrl: sanitizeSignatureUrl(obj.providerSignatureDataUrl),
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

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export async function readPlatformBillingConfig(): Promise<PlatformBillingConfigRecord> {
  if (runtimePlatformBilling) return runtimePlatformBilling;
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (rawRecord.platformBilling && typeof rawRecord.platformBilling === 'object') {
    const obj = rawRecord.platformBilling as Record<string, unknown>;
    const cfg: PlatformBillingConfigRecord = {
      bankName: String(obj.bankName || DEFAULT_PLATFORM_BILLING.bankName).trim().slice(0, 80),
      accountNumber: String(obj.accountNumber || DEFAULT_PLATFORM_BILLING.accountNumber).trim().slice(0, 50),
      accountHolder: String(obj.accountHolder || DEFAULT_PLATFORM_BILLING.accountHolder).trim().slice(0, 120),
      qrisImageUrl: sanitizeSafeDisplayUrl(obj.qrisImageUrl),
      qrisNote: obj.qrisNote ? String(obj.qrisNote).trim().slice(0, 400) : DEFAULT_PLATFORM_BILLING.qrisNote,
      whatsappContact: obj.whatsappContact
        ? normalizeServerPhone(String(obj.whatsappContact))
        : DEFAULT_PLATFORM_BILLING.whatsappContact,
      dpPercentage: clampInt(obj.dpPercentage, DEFAULT_PLATFORM_BILLING.dpPercentage, 1, 100),
      trialDays: clampInt(obj.trialDays, DEFAULT_PLATFORM_BILLING.trialDays, 1, 30),
      providerName: obj.providerName
        ? String(obj.providerName).trim().slice(0, 120)
        : DEFAULT_PLATFORM_BILLING.providerName,
      providerTagline: obj.providerTagline
        ? String(obj.providerTagline).trim().slice(0, 160)
        : DEFAULT_PLATFORM_BILLING.providerTagline,
      providerSignatureDataUrl: sanitizeSignatureUrl(obj.providerSignatureDataUrl),
    };
    runtimePlatformBilling = cfg;
    return cfg;
  }
  return { ...DEFAULT_PLATFORM_BILLING };
}

export async function writePlatformBillingConfig(
  input: Partial<PlatformBillingConfigRecord>
): Promise<PlatformBillingConfigRecord> {
  const current = await readPlatformBillingConfig();
  const next: PlatformBillingConfigRecord = {
    bankName:
      input.bankName !== undefined
        ? String(input.bankName).trim().slice(0, 80) || DEFAULT_PLATFORM_BILLING.bankName
        : current.bankName,
    accountNumber:
      input.accountNumber !== undefined
        ? String(input.accountNumber).trim().slice(0, 50) || DEFAULT_PLATFORM_BILLING.accountNumber
        : current.accountNumber,
    accountHolder:
      input.accountHolder !== undefined
        ? String(input.accountHolder).trim().slice(0, 120) || DEFAULT_PLATFORM_BILLING.accountHolder
        : current.accountHolder,
    qrisImageUrl:
      input.qrisImageUrl !== undefined
        ? String(input.qrisImageUrl).trim()
          ? sanitizeSafeDisplayUrl(input.qrisImageUrl)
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
        ? clampInt(input.dpPercentage, current.dpPercentage, 1, 100)
        : current.dpPercentage,
    trialDays:
      input.trialDays !== undefined
        ? clampInt(input.trialDays, current.trialDays, 1, 30)
        : current.trialDays,
    providerName:
      input.providerName !== undefined
        ? String(input.providerName).trim().slice(0, 120) || DEFAULT_PLATFORM_BILLING.providerName
        : current.providerName || DEFAULT_PLATFORM_BILLING.providerName,
    providerTagline:
      input.providerTagline !== undefined
        ? String(input.providerTagline).trim().slice(0, 160) || DEFAULT_PLATFORM_BILLING.providerTagline
        : current.providerTagline || DEFAULT_PLATFORM_BILLING.providerTagline,
    providerSignatureDataUrl:
      input.providerSignatureDataUrl !== undefined
        ? String(input.providerSignatureDataUrl).trim()
          ? sanitizeSignatureUrl(input.providerSignatureDataUrl)
          : undefined
        : current.providerSignatureDataUrl,
  };
  runtimePlatformBilling = next;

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
  }
  return next;
}

let runtimeGlobalDocumentTemplates: GlobalDocumentTemplatesConfig | null = null;

export async function readPlatformDocumentTemplatesConfig(): Promise<GlobalDocumentTemplatesConfig> {
  if (runtimeGlobalDocumentTemplates) return runtimeGlobalDocumentTemplates;
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (
    rawRecord.globalDocumentTemplates &&
    typeof rawRecord.globalDocumentTemplates === 'object'
  ) {
    const parsed = sanitizeGlobalDocumentTemplatesConfig(rawRecord.globalDocumentTemplates);
    runtimeGlobalDocumentTemplates = parsed;
    return parsed;
  }
  return sanitizeGlobalDocumentTemplatesConfig(DEFAULT_GLOBAL_DOCUMENT_TEMPLATES);
}

export async function writePlatformDocumentTemplatesConfig(
  input: unknown,
  updatedBy?: string
): Promise<GlobalDocumentTemplatesConfig> {
  const sanitized = sanitizeGlobalDocumentTemplatesConfig(input);
  const next: GlobalDocumentTemplatesConfig = {
    ...sanitized,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy ? String(updatedBy).trim().slice(0, 100) : sanitized.updatedBy,
  };
  runtimeGlobalDocumentTemplates = next;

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
  }
  return next;
}

let runtimePlatformSeo: PlatformSeoConfig | null = null;

export function sanitizePlatformSeoConfig(raw: unknown): PlatformSeoConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawImage = typeof obj.defaultOgImage === 'string' ? obj.defaultOgImage.trim() : '';
  const safeImage =
    rawImage && !/^data:/i.test(rawImage)
      ? sanitizeSafeDisplayUrl(rawImage, { allowPdfDataUrl: false }) || ''
      : '';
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

export async function readPlatformSeoConfig(): Promise<PlatformSeoConfig> {
  if (runtimePlatformSeo) return runtimePlatformSeo;
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (rawRecord.platformSeo && typeof rawRecord.platformSeo === 'object') {
    const parsed = sanitizePlatformSeoConfig(rawRecord.platformSeo);
    runtimePlatformSeo = parsed;
    return parsed;
  }
  return sanitizePlatformSeoConfig({});
}

export async function writePlatformSeoConfig(
  input: unknown,
  updatedBy?: string
): Promise<PlatformSeoConfig> {
  const sanitized = sanitizePlatformSeoConfig(input);
  const next: PlatformSeoConfig = {
    ...sanitized,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy ? String(updatedBy).trim().slice(0, 100) : sanitized.updatedBy,
  };
  runtimePlatformSeo = next;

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
  }
  return next;
}

function sanitizePaymentHistory(raw: unknown): SubscriptionPaymentRecordItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => ({
      id: String(p.id || `subpay-${crypto.randomUUID()}`),
      stage: (
        p.stage === 'dp' || p.stage === 'pelunasan' ? p.stage : 'full'
      ) as SubscriptionPaymentRecordItem['stage'],
      amount: Math.max(0, Math.round(Number(p.amount) || 0)),
      paymentMethod: (
        p.paymentMethod === 'qris'
          ? 'qris'
          : p.paymentMethod === 'virtual_account'
          ? 'virtual_account'
          : 'transfer_bank'
      ) as SubscriptionPaymentRecordItem['paymentMethod'],
      paymentBankName: p.paymentBankName ? String(p.paymentBankName) : undefined,
      paymentSenderName: p.paymentSenderName ? String(p.paymentSenderName) : undefined,
      paymentReceiptUrl: p.paymentReceiptUrl ? String(p.paymentReceiptUrl) : undefined,
      paymentNotes: p.paymentNotes ? String(p.paymentNotes) : undefined,
      status: (
        p.status === 'confirmed' || p.status === 'rejected' ? p.status : 'waiting_confirmation'
      ) as SubscriptionPaymentRecordItem['status'],
      submittedAt: String(p.submittedAt || new Date().toISOString()),
      confirmedAt: p.confirmedAt ? String(p.confirmedAt) : undefined,
      confirmedBy: p.confirmedBy ? String(p.confirmedBy) : undefined,
      rejectionReason: p.rejectionReason ? String(p.rejectionReason) : undefined,
    }));
}

export async function readSubscriptionOrders(): Promise<TenantSubscriptionOrderRecord[]> {
  if (runtimeSubscriptionOrders) {
    return runtimeSubscriptionOrders;
  }
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (Array.isArray(rawRecord.subscriptionOrders)) {
    const parsed = rawRecord.subscriptionOrders
      .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
      .map((o) => {
        const billingCycle = (o.billingCycle === 'yearly' ? 'yearly' : 'monthly') as
          | 'monthly'
          | 'yearly';
        const amount = Math.max(0, Math.round(Number(o.amount) || 0));
        const durationCount = Math.max(1, Math.round(Number(o.durationCount) || 1));
        const minDuration = Math.max(1, Math.round(Number(o.minDuration) || 1));
        const unitPrice = Math.max(0, Math.round(Number(o.unitPrice) || Math.round(amount / durationCount)));
        const dpPercentage = clampInt(o.dpPercentage, 30, 1, 100);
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
        ) as TenantSubscriptionOrderRecord['status'];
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
        let history = sanitizePaymentHistory(o.paymentHistory);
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
          trialDays: clampInt(o.trialDays, 3, 1, 30),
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
          contractData: sanitizeContractRecord(o.contractData),
        };
      })
      .filter((o) => Boolean(o.id && o.invoiceCode));
    runtimeSubscriptionOrders = parsed;
    return parsed;
  }
  return [];
}

async function persistSubscriptionOrders(
  orders: TenantSubscriptionOrderRecord[]
): Promise<TenantSubscriptionOrderRecord[]> {
  const limited = orders.slice(0, 200);
  runtimeSubscriptionOrders = limited;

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
  }
  return limited;
}

function generateSubInvoiceCode(existing: TenantSubscriptionOrderRecord[]): string {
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

export async function createSubscriptionCheckoutOrder(params: {
  tenantId: string;
  serviceId: string;
  billingCycle?: 'monthly' | 'yearly';
  durationCount?: number;
  paymentPlan?: 'dp' | 'full';
  paymentMethod: 'transfer_bank' | 'qris' | 'virtual_account';
  paymentBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentNotes?: string;
  submittedByEmail?: string;
  submittedByName?: string;
}): Promise<TenantSubscriptionOrderRecord> {
  const tid = sanitizeTenantId(params.tenantId);
  const [services, tenants, existingOrders, billingCfg] = await Promise.all([
    readPlatformServices(),
    listTenantsFromDb(),
    readSubscriptionOrders(),
    readPlatformBillingConfig(),
  ]);
  const chosen = services.find((s) => s.id === params.serviceId && s.isActive);
  if (!chosen) {
    throw new Error('Layanan langganan tidak ditemukan atau sedang nonaktif.');
  }

  const supportsMonthly = Boolean(
    (chosen.monthlyPrice && chosen.monthlyPrice > 0) || chosen.billingCycle === 'monthly'
  );
  const supportsYearly = Boolean(
    (chosen.yearlyPrice && chosen.yearlyPrice > 0) || chosen.billingCycle === 'yearly'
  );
  const effectiveCycle: 'monthly' | 'yearly' =
    params.billingCycle === 'yearly' && supportsYearly
      ? 'yearly'
      : params.billingCycle === 'monthly' && supportsMonthly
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
  const requestedDuration = Math.round(Number(params.durationCount) || minDuration);
  if (requestedDuration < minDuration) {
    throw new Error(
      `Minimal pembelian paket "${chosen.name}" adalah ${minDuration} ${
        effectiveCycle === 'yearly' ? 'tahun' : 'bulan'
      }.`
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
  const dpPercentage = clampInt(billingCfg.dpPercentage, 30, 1, 100);
  const trialDays = clampInt(billingCfg.trialDays, 3, 1, 30);
  const paymentPlan: 'dp' | 'full' = params.paymentPlan === 'dp' ? 'dp' : 'full';
  const dpAmount = Math.round((totalAmount * dpPercentage) / 100);
  const initialPayAmount = paymentPlan === 'dp' ? dpAmount : totalAmount;

  const tenant = tenants.find((t) => t.id === tid) || {
    ...DEFAULT_TENANT_RECORD,
    id: tid,
    slug: tid,
  };

  const cycleTag = effectiveCycle === 'yearly' ? 'Tahunan' : 'Bulanan';
  const displayServiceName =
    supportsMonthly && supportsYearly && !/bulanan|tahunan/i.test(chosen.name)
      ? `${chosen.name} (${cycleTag})`
      : chosen.name;

  const receiptUrl = sanitizeSafeDisplayUrl(params.paymentReceiptUrl);
  const hasPaymentProof = Boolean(params.paymentSenderName?.trim() || receiptUrl);
  const nowIso = new Date().toISOString();
  const initialHistory: SubscriptionPaymentRecordItem[] = hasPaymentProof
    ? [
        {
          id: `subpay-${crypto.randomUUID()}`,
          stage: paymentPlan === 'dp' ? 'dp' : 'full',
          amount: initialPayAmount,
          paymentMethod: params.paymentMethod || 'transfer_bank',
          paymentBankName: params.paymentBankName?.trim().slice(0, 80) || undefined,
          paymentSenderName: params.paymentSenderName?.trim().slice(0, 120) || undefined,
          paymentReceiptUrl: receiptUrl,
          paymentNotes: params.paymentNotes?.trim().slice(0, 500) || undefined,
          status: 'waiting_confirmation',
          submittedAt: nowIso,
        },
      ]
    : [];

  const newOrder: TenantSubscriptionOrderRecord = {
    id: `subord-${crypto.randomUUID()}`,
    invoiceCode: generateSubInvoiceCode(existingOrders),
    tenantId: tid,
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
    paymentMethod: params.paymentMethod || 'transfer_bank',
    paymentBankName: params.paymentBankName?.trim().slice(0, 80) || undefined,
    paymentSenderName: params.paymentSenderName?.trim().slice(0, 120) || undefined,
    paymentReceiptUrl: receiptUrl,
    paymentNotes: params.paymentNotes?.trim().slice(0, 500) || undefined,
    submittedByEmail: params.submittedByEmail?.trim().slice(0, 120) || undefined,
    submittedByName: params.submittedByName?.trim().slice(0, 120) || undefined,
    status: hasPaymentProof ? 'waiting_confirmation' : 'pending_payment',
    createdAt: nowIso,
    paidSubmittedAt: hasPaymentProof ? nowIso : undefined,
    paymentHistory: initialHistory,
  };

  await persistSubscriptionOrders([newOrder, ...existingOrders]);
  return newOrder;
}

export async function submitSubscriptionOrderPayment(params: {
  orderId: string;
  tenantId: string;
  isSuperAdmin: boolean;
  paymentPlan?: 'dp' | 'full';
  paymentMethod?: 'transfer_bank' | 'qris' | 'virtual_account';
  paymentBankName?: string;
  paymentSenderName?: string;
  paymentReceiptUrl?: string;
  paymentNotes?: string;
}): Promise<TenantSubscriptionOrderRecord> {
  const orders = await readSubscriptionOrders();
  const target = orders.find((o) => o.id === params.orderId);
  if (!target) {
    throw new Error('Order checkout langganan tidak ditemukan.');
  }
  if (!params.isSuperAdmin && target.tenantId !== sanitizeTenantId(params.tenantId)) {
    throw new Error('Anda tidak memiliki akses ke tagihan langganan tenant lain.');
  }
  if (target.status === 'confirmed' && target.remainingAmount <= 0) {
    throw new Error('Tagihan langganan ini sudah terkonfirmasi lunas dan aktif.');
  }

  const nowIso = new Date().toISOString();
  const receiptUrl = sanitizeSafeDisplayUrl(params.paymentReceiptUrl);
  const hasExistingWaiting = (target.paymentHistory || []).some(
    (p) => p.status === 'waiting_confirmation'
  );
  if (hasExistingWaiting && target.status === 'waiting_confirmation') {
    throw new Error('Pembayaran sebelumnya sedang menunggu konfirmasi Super Admin.');
  }

  const isPelunasan = target.paidAmount > 0 && target.remainingAmount > 0;
  const chosenPlan: 'dp' | 'full' = isPelunasan
    ? 'full'
    : params.paymentPlan === 'dp' || params.paymentPlan === 'full'
    ? params.paymentPlan
    : target.paymentPlan;
  const stage: SubscriptionPaymentRecordItem['stage'] = isPelunasan
    ? 'pelunasan'
    : chosenPlan === 'dp'
    ? 'dp'
    : 'full';
  const payAmount = isPelunasan
    ? target.remainingAmount
    : chosenPlan === 'dp'
    ? target.dpAmount || Math.round((target.amount * (target.dpPercentage || 30)) / 100)
    : target.amount;

  const paymentEntry: SubscriptionPaymentRecordItem = {
    id: `subpay-${crypto.randomUUID()}`,
    stage,
    amount: payAmount,
    paymentMethod: params.paymentMethod || target.paymentMethod,
    paymentBankName: params.paymentBankName?.trim().slice(0, 80) || undefined,
    paymentSenderName: params.paymentSenderName?.trim().slice(0, 120) || undefined,
    paymentReceiptUrl: receiptUrl,
    paymentNotes: params.paymentNotes?.trim().slice(0, 500) || undefined,
    status: 'waiting_confirmation',
    submittedAt: nowIso,
  };

  const updated: TenantSubscriptionOrderRecord = {
    ...target,
    paymentPlan: isPelunasan ? target.paymentPlan : chosenPlan,
    paymentMethod: params.paymentMethod || target.paymentMethod,
    paymentBankName:
      params.paymentBankName !== undefined
        ? params.paymentBankName.trim().slice(0, 80) || undefined
        : target.paymentBankName,
    paymentSenderName:
      params.paymentSenderName !== undefined
        ? params.paymentSenderName.trim().slice(0, 120) || undefined
        : target.paymentSenderName,
    paymentReceiptUrl: receiptUrl || target.paymentReceiptUrl,
    paymentNotes:
      params.paymentNotes !== undefined
        ? params.paymentNotes.trim().slice(0, 500) || undefined
        : target.paymentNotes,
    status: 'waiting_confirmation',
    paidSubmittedAt: nowIso,
    rejectionReason: undefined,
    paymentHistory: [...(target.paymentHistory || []), paymentEntry],
  };

  await persistSubscriptionOrders(orders.map((o) => (o.id === target.id ? updated : o)));
  return updated;
}

export async function approveSubscriptionOrder(params: {
  orderId: string;
  confirmedByName: string;
}): Promise<{
  order: TenantSubscriptionOrderRecord;
  tenant: TenantServerRecord;
  subscription: TenantSubscriptionMeta;
}> {
  const [orders, billingCfg] = await Promise.all([
    readSubscriptionOrders(),
    readPlatformBillingConfig(),
  ]);
  const target = orders.find((o) => o.id === params.orderId);
  if (!target) {
    throw new Error('Order langganan tidak ditemukan.');
  }

  const nowIso = new Date().toISOString();
  const confirmedBy = params.confirmedByName.trim().slice(0, 120) || 'Super Admin';
  const history = [...(target.paymentHistory || [])];
  const waitingIdx = history.findIndex((p) => p.status === 'waiting_confirmation');
  const pendingPayment = waitingIdx >= 0 ? history[waitingIdx] : null;
  const effectiveStage: SubscriptionPaymentRecordItem['stage'] = pendingPayment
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
  const effectiveTrialDays = clampInt(target.trialDays || billingCfg.trialDays, 3, 1, 30);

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

  const result = await subscribeTenantToService(target.tenantId, target.serviceId, {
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

  const updatedOrder: TenantSubscriptionOrderRecord = {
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

  await persistSubscriptionOrders(orders.map((o) => (o.id === target.id ? updatedOrder : o)));
  return {
    order: updatedOrder,
    tenant: result.tenant,
    subscription: result.subscription,
  };
}

export async function rejectSubscriptionOrder(params: {
  orderId: string;
  reason?: string;
}): Promise<TenantSubscriptionOrderRecord> {
  const orders = await readSubscriptionOrders();
  const target = orders.find((o) => o.id === params.orderId);
  if (!target) {
    throw new Error('Order langganan tidak ditemukan.');
  }
  if (target.status === 'confirmed' && target.remainingAmount <= 0) {
    throw new Error('Order yang sudah terkonfirmasi lunas tidak dapat ditolak.');
  }

  const cleanReason =
    params.reason?.trim().slice(0, 300) ||
    'Bukti pembayaran belum sesuai. Silakan periksa dan kirim ulang bukti transfer.';
  const history = [...(target.paymentHistory || [])];
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].status === 'waiting_confirmation') {
      history[i] = {
        ...history[i],
        status: 'rejected',
        rejectionReason: cleanReason,
      };
      break;
    }
  }

  const hasConfirmedDp = target.paidAmount > 0 && target.remainingAmount > 0;
  const updated: TenantSubscriptionOrderRecord = {
    ...target,
    status: hasConfirmedDp ? 'trial_active' : 'rejected',
    rejectionReason: cleanReason,
    paymentHistory: history,
  };

  await persistSubscriptionOrders(orders.map((o) => (o.id === target.id ? updated : o)));
  return updated;
}

async function persistTenantContractEntry(
  tid: string,
  contract: SubscriptionContractSignatureRecord
): Promise<void> {
  const cleanTid = sanitizeTenantId(tid);
  runtimeTenantContracts.set(cleanTid, contract);
  const nowIso = new Date().toISOString();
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
    const currentContracts =
      existingIntegrationCfg.tenantContracts &&
      typeof existingIntegrationCfg.tenantContracts === 'object'
        ? (existingIntegrationCfg.tenantContracts as Record<string, unknown>)
        : {};

    await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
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
            [cleanTid]: contract,
          },
        },
        updated_at: nowIso,
      },
    ]);
  }
}

export async function readAllTenantSubscriptionContracts(): Promise<
  Record<string, SubscriptionContractSignatureRecord>
> {
  const result: Record<string, SubscriptionContractSignatureRecord> = {};
  const { saved } = await readRawIntegrationState('default');
  const rawRecord = saved as unknown as Record<string, unknown>;
  if (rawRecord.tenantContracts && typeof rawRecord.tenantContracts === 'object') {
    const mapObj = rawRecord.tenantContracts as Record<string, unknown>;
    for (const [k, v] of Object.entries(mapObj)) {
      const parsed = sanitizeContractRecord(v);
      if (parsed) {
        const cleanTid = sanitizeTenantId(k);
        result[cleanTid] = parsed;
        runtimeTenantContracts.set(cleanTid, parsed);
      }
    }
  }
  for (const [tid, contract] of runtimeTenantContracts.entries()) {
    if (!result[tid]) {
      result[tid] = contract;
    }
  }
  return result;
}

export async function readTenantSubscriptionContract(
  tenantId: string
): Promise<SubscriptionContractSignatureRecord | null> {
  const tid = sanitizeTenantId(tenantId);
  if (runtimeTenantContracts.has(tid)) {
    return runtimeTenantContracts.get(tid) || null;
  }
  const allContracts = await readAllTenantSubscriptionContracts();
  return allContracts[tid] || null;
}

export async function signTenantSubscriptionContract(params: {
  tenantId: string;
  isSuperAdmin: boolean;
  orderId?: string;
  contractNumber?: string;
  ownerName: string;
  businessName: string;
  businessField?: string;
  whatsappNumber?: string;
  clientSignatureDataUrl: string;
  signedByName?: string;
}): Promise<{
  contract: SubscriptionContractSignatureRecord;
  order?: TenantSubscriptionOrderRecord;
}> {
  const tid = sanitizeTenantId(params.tenantId);
  const ownerName = String(params.ownerName || '').trim().slice(0, 120);
  const businessName = String(params.businessName || '').trim().slice(0, 120);
  const businessField =
    String(params.businessField || '').trim().slice(0, 160) ||
    'Wedding Decoration & Make Up Artist';
  const whatsappNumber = String(params.whatsappNumber || '').trim().slice(0, 32) || undefined;
  const cleanSignature = sanitizeSignatureUrl(params.clientSignatureDataUrl);

  if (!ownerName) {
    throw new Error('Nama pemilik wajib diisi sebelum menandatangani kontrak.');
  }
  if (!businessName) {
    throw new Error('Nama website / bisnis wajib diisi.');
  }
  if (!cleanSignature) {
    throw new Error('Gambar tanda tangan digital tidak valid atau terlalu besar.');
  }

  const nowIso = new Date().toISOString();
  const billingCfg = await readPlatformBillingConfig();
  const existingContract = await readTenantSubscriptionContract(tid);
  const orders = await readSubscriptionOrders();
  const targetOrder = params.orderId
    ? orders.find((o) => o.id === params.orderId)
    : undefined;

  if (targetOrder && !params.isSuperAdmin && targetOrder.tenantId !== tid) {
    throw new Error('Anda tidak memiliki akses ke kontrak tenant lain.');
  }

  const existingTargetContract = targetOrder ? targetOrder.contractData : existingContract;
  const existingVerStatus =
    existingTargetContract?.verificationStatus ||
    (existingTargetContract?.clientSignatureDataUrl ? 'pending_verification' : undefined);
  if (existingTargetContract?.clientSignatureDataUrl && existingVerStatus !== 'rejected') {
    throw new Error(
      existingVerStatus === 'verified'
        ? 'Kontrak ini sudah ditandatangani, diverifikasi Super Admin, dan terkunci sebagai arsip.'
        : 'Kontrak ini sudah ditandatangani dan terkunci di arsip sambil menunggu verifikasi Super Admin.'
    );
  }

  const contractNumber =
    params.contractNumber?.trim().slice(0, 80) ||
    targetOrder?.contractData?.contractNumber ||
    (targetOrder ? `MCD/PNW/${targetOrder.invoiceCode}` : existingContract?.contractNumber) ||
    `MCD/PNW/${tid.toUpperCase()}/2026`;

  const nextContract: SubscriptionContractSignatureRecord = {
    contractNumber,
    orderId: targetOrder?.id,
    ownerName,
    businessName,
    businessField,
    whatsappNumber,
    agreementDate: nowIso.split('T')[0],
    clientSignatureDataUrl: cleanSignature,
    clientSignedAt: nowIso,
    clientSignedByName: params.signedByName?.trim().slice(0, 120) || ownerName,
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

  let updatedOrder: TenantSubscriptionOrderRecord | undefined;
  if (targetOrder) {
    updatedOrder = {
      ...targetOrder,
      contractData: nextContract,
    };
    await persistSubscriptionOrders(
      orders.map((o) => (o.id === targetOrder.id ? updatedOrder! : o))
    );
  }

  await persistTenantContractEntry(tid, nextContract);

  return { contract: nextContract, order: updatedOrder };
}

export async function signProviderSubscriptionOrderContract(params: {
  orderId: string;
  providerSignatureDataUrl: string;
  providerSignedByName?: string;
}): Promise<TenantSubscriptionOrderRecord> {
  const cleanSig = sanitizeSignatureUrl(params.providerSignatureDataUrl);
  if (!cleanSig) {
    throw new Error('Gambar tanda tangan digital penyedia layanan tidak valid.');
  }
  const orders = await readSubscriptionOrders();
  const target = orders.find((o) => o.id === params.orderId);
  if (!target) {
    throw new Error('Order langganan tidak ditemukan.');
  }
  const nowIso = new Date().toISOString();
  const billingCfg = await readPlatformBillingConfig();
  const baseContract: SubscriptionContractSignatureRecord = target.contractData || {
    contractNumber: `MCD/PNW/${target.invoiceCode}`,
    orderId: target.id,
    ownerName: target.submittedByName || target.tenantName,
    businessName: target.tenantName,
    businessField: 'Wedding Decoration & Make Up Artist',
    agreementDate: nowIso.split('T')[0],
  };
  const updatedContract: SubscriptionContractSignatureRecord = {
    ...baseContract,
    orderId: target.id,
    providerSignatureDataUrl: cleanSig,
    providerSignedAt: nowIso,
    providerSignedByName:
      params.providerSignedByName?.trim().slice(0, 120) ||
      billingCfg.providerName ||
      'Media Creative Digital',
    signatureHash:
      baseContract.signatureHash ||
      `SIG-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
  };
  const updatedOrder: TenantSubscriptionOrderRecord = {
    ...target,
    contractData: updatedContract,
  };
  await persistSubscriptionOrders(orders.map((o) => (o.id === target.id ? updatedOrder : o)));
  const currentTenantContract = await readTenantSubscriptionContract(target.tenantId);
  if (
    currentTenantContract &&
    (currentTenantContract.orderId === target.id ||
      currentTenantContract.contractNumber === updatedContract.contractNumber)
  ) {
    await persistTenantContractEntry(target.tenantId, updatedContract);
  }
  return updatedOrder;
}

export async function listAllContractsForSuperAdmin(): Promise<{
  contracts: SuperAdminContractListItemRecord[];
  platformBilling: PlatformBillingConfigRecord;
}> {
  const [tenants, orders, tenantContractsMap, platformBilling] = await Promise.all([
    listTenantsFromDb(),
    readSubscriptionOrders(),
    readAllTenantSubscriptionContracts(),
    readPlatformBillingConfig(),
  ]);

  const tenantMap = new Map(tenants.map((t) => [t.id, t]));
  const items: SuperAdminContractListItemRecord[] = [];
  const representedOrderIds = new Set<string>();
  const representedSignatures = new Set<string>();

  for (const o of orders) {
    representedOrderIds.add(o.id);
    const t = tenantMap.get(o.tenantId);
    const c = o.contractData;
    if (c?.signatureHash) representedSignatures.add(`${o.tenantId}:${c.signatureHash}`);
    if (c?.contractNumber) representedSignatures.add(`${o.tenantId}:${c.contractNumber}`);

    const contractData: SubscriptionContractSignatureRecord = c || {
      contractNumber: `MCD/PNW/${o.invoiceCode}`,
      orderId: o.id,
      ownerName: o.submittedByName || t?.name || o.tenantName,
      businessName: t?.name || o.tenantName,
      businessField: 'Wedding Decoration & Make Up Artist',
      agreementDate: o.createdAt.split('T')[0],
    };
    const verificationStatus: SuperAdminContractListItemRecord['verificationStatus'] =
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
    const verificationStatus: SuperAdminContractListItemRecord['verificationStatus'] =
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

  const priorityRank: Record<SuperAdminContractListItemRecord['verificationStatus'], number> = {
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

export async function verifySuperAdminContract(params: {
  key: string;
  verifiedByName?: string;
  verificationNotes?: string;
  providerSignatureDataUrl?: string;
}): Promise<SuperAdminContractListItemRecord> {
  const key = String(params.key || '').trim();
  const nowIso = new Date().toISOString();
  const billingCfg = await readPlatformBillingConfig();
  const verifiedBy = String(params.verifiedByName || 'Super Admin').trim().slice(0, 120);
  const verificationNotes = params.verificationNotes
    ? String(params.verificationNotes).trim().slice(0, 500)
    : undefined;
  const customProviderSig = params.providerSignatureDataUrl
    ? sanitizeSignatureUrl(params.providerSignatureDataUrl)
    : undefined;

  if (key.startsWith('order:')) {
    const orderId = key.slice('order:'.length);
    const orders = await readSubscriptionOrders();
    const target = orders.find((o) => o.id === orderId);
    if (!target) {
      throw new Error('Kontrak order tidak ditemukan.');
    }
    const base = target.contractData;
    if (!base?.clientSignatureDataUrl) {
      throw new Error('Kontrak ini belum ditandatangani oleh Owner bisnis.');
    }
    const providerSig =
      customProviderSig || base.providerSignatureDataUrl || billingCfg.providerSignatureDataUrl;
    const updatedContract: SubscriptionContractSignatureRecord = {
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
    const updatedOrder: TenantSubscriptionOrderRecord = {
      ...target,
      contractData: updatedContract,
    };
    await persistSubscriptionOrders(orders.map((o) => (o.id === target.id ? updatedOrder : o)));
    const tenantSnapshot = await readTenantSubscriptionContract(target.tenantId);
    if (
      !tenantSnapshot ||
      tenantSnapshot.orderId === target.id ||
      tenantSnapshot.contractNumber === updatedContract.contractNumber
    ) {
      await persistTenantContractEntry(target.tenantId, updatedContract);
    }
    const { contracts } = await listAllContractsForSuperAdmin();
    const refreshed = contracts.find((c) => c.key === key);
    if (refreshed) return refreshed;
  } else if (key.startsWith('tenant:')) {
    const tid = sanitizeTenantId(key.slice('tenant:'.length));
    const base = await readTenantSubscriptionContract(tid);
    if (!base || !base.clientSignatureDataUrl) {
      throw new Error('Kontrak tenant belum ditandatangani oleh Owner bisnis.');
    }
    const providerSig =
      customProviderSig || base.providerSignatureDataUrl || billingCfg.providerSignatureDataUrl;
    const updatedContract: SubscriptionContractSignatureRecord = {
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
    await persistTenantContractEntry(tid, updatedContract);
    if (updatedContract.orderId) {
      const orders = await readSubscriptionOrders();
      const linked = orders.find((o) => o.id === updatedContract.orderId);
      if (linked) {
        await persistSubscriptionOrders(
          orders.map((o) => (o.id === linked.id ? { ...o, contractData: updatedContract } : o))
        );
      }
    }
    const { contracts } = await listAllContractsForSuperAdmin();
    const refreshed = contracts.find((c) => c.key === key);
    if (refreshed) return refreshed;
  }

  throw new Error('Kontrak tidak ditemukan atau format kunci tidak valid.');
}

export async function rejectSuperAdminContract(params: {
  key: string;
  reason?: string;
}): Promise<SuperAdminContractListItemRecord> {
  const key = String(params.key || '').trim();
  const nowIso = new Date().toISOString();
  const rejectionReason =
    String(params.reason || '').trim().slice(0, 500) ||
    'Tanda tangan atau data identitas perlu diperbaiki oleh Owner bisnis.';

  if (key.startsWith('order:')) {
    const orderId = key.slice('order:'.length);
    const orders = await readSubscriptionOrders();
    const target = orders.find((o) => o.id === orderId);
    if (!target || !target.contractData?.clientSignatureDataUrl) {
      throw new Error('Kontrak order yang dapat ditolak tidak ditemukan.');
    }
    const updatedContract: SubscriptionContractSignatureRecord = {
      ...target.contractData,
      verificationStatus: 'rejected',
      rejectedAt: nowIso,
      rejectionReason,
      verifiedAt: undefined,
      verifiedBy: undefined,
    };
    const updatedOrder: TenantSubscriptionOrderRecord = {
      ...target,
      contractData: updatedContract,
    };
    await persistSubscriptionOrders(orders.map((o) => (o.id === target.id ? updatedOrder : o)));
    const tenantSnapshot = await readTenantSubscriptionContract(target.tenantId);
    if (
      tenantSnapshot &&
      (tenantSnapshot.orderId === target.id ||
        tenantSnapshot.contractNumber === updatedContract.contractNumber)
    ) {
      await persistTenantContractEntry(target.tenantId, updatedContract);
    }
    const { contracts } = await listAllContractsForSuperAdmin();
    const refreshed = contracts.find((c) => c.key === key);
    if (refreshed) return refreshed;
  } else if (key.startsWith('tenant:')) {
    const tid = sanitizeTenantId(key.slice('tenant:'.length));
    const base = await readTenantSubscriptionContract(tid);
    if (!base || !base.clientSignatureDataUrl) {
      throw new Error('Kontrak tenant yang dapat ditolak tidak ditemukan.');
    }
    const updatedContract: SubscriptionContractSignatureRecord = {
      ...base,
      verificationStatus: 'rejected',
      rejectedAt: nowIso,
      rejectionReason,
      verifiedAt: undefined,
      verifiedBy: undefined,
    };
    await persistTenantContractEntry(tid, updatedContract);
    if (updatedContract.orderId) {
      const orders = await readSubscriptionOrders();
      const linked = orders.find((o) => o.id === updatedContract.orderId);
      if (linked) {
        await persistSubscriptionOrders(
          orders.map((o) => (o.id === linked.id ? { ...o, contractData: updatedContract } : o))
        );
      }
    }
    const { contracts } = await listAllContractsForSuperAdmin();
    const refreshed = contracts.find((c) => c.key === key);
    if (refreshed) return refreshed;
  }

  throw new Error('Kontrak tidak ditemukan atau format kunci tidak valid.');
}

export interface SuperAdminResetRequestInput {
  mode: 'bulk' | 'selected';
  reason: string;
  performedBy: string;
  tenantName?: string;
  resetBookings?: boolean;
  resetPayments?: boolean;
  resetExpenses?: boolean;
  resetOpeningBalances?: boolean;
  resetPromoUsage?: boolean;
  resetReviews?: boolean;
  resetSchedule?: boolean;
  bookingIds?: string[];
  paymentTransactionIds?: string[];
  expenseIds?: string[];
}

function calcTotalBalanceServer(
  cashAccounts: Array<Record<string, unknown>>,
  paymentTransactions: Array<Record<string, unknown>>
): { totalBalance: number; openingBalanceTotal: number } {
  const openingBalanceTotal = cashAccounts.reduce(
    (sum, a) => sum + (Number.isFinite(Number(a.openingBalance)) ? Number(a.openingBalance) : 0),
    0
  );
  const netTx = paymentTransactions.reduce((sum, tx) => {
    if (tx.verificationStatus === 'rejected') return sum;
    const amt = Number.isFinite(Number(tx.amount)) ? Number(tx.amount) : 0;
    return sum + (tx.direction === 'out' ? -amt : amt);
  }, 0);
  return {
    totalBalance: Math.round(openingBalanceTotal + netTx),
    openingBalanceTotal: Math.round(openingBalanceTotal),
  };
}

function collectBookingDisplayCode(b: Record<string, unknown>): string {
  return String(b.soCode || b.blCode || b.inCode || b.bookingCode || b.id || '').trim();
}

export async function getTenantResetAuditAndSummary(
  safeUrl: string,
  apiKey: string,
  tenantId: string
) {
  const tid = sanitizeTenantId(tenantId);
  const [snapshot, configRows] = await Promise.all([
    pullStoreFromSupabase(safeUrl, apiKey, tid),
    selectSupabaseTable(
      safeUrl,
      apiKey,
      'mua_atelier_config',
      `id=eq.${encodeURIComponent(tid)}&select=integration_config`
    ).catch(() => []),
  ]);

  const bookings = (snapshot.bookings || []) as Array<Record<string, unknown>>;
  const paymentTransactions = (snapshot.paymentTransactions || []) as Array<Record<string, unknown>>;
  const expenses = (snapshot.expenses || []) as Array<Record<string, unknown>>;
  const reviews = (snapshot.reviews || []) as Array<Record<string, unknown>>;
  const schedule = (snapshot.schedule || []) as Array<Record<string, unknown>>;
  const promotions = (snapshot.promotions || []) as Array<Record<string, unknown>>;
  const cashAccounts = (snapshot.cashAccounts || []) as Array<Record<string, unknown>>;

  const { totalBalance, openingBalanceTotal } = calcTotalBalanceServer(
    cashAccounts,
    paymentTransactions
  );

  const cfg =
    configRows[0]?.integration_config && typeof configRows[0].integration_config === 'object'
      ? (configRows[0].integration_config as Record<string, unknown>)
      : {};
  const meta =
    cfg.catalogMeta && typeof cfg.catalogMeta === 'object'
      ? (cfg.catalogMeta as Record<string, unknown>)
      : {};
  const logs = Array.isArray(meta.resetAuditLogs) ? meta.resetAuditLogs : [];

  return {
    summary: {
      bookings: bookings.length,
      paymentTransactions: paymentTransactions.length,
      expenses: expenses.length,
      reviews: reviews.length,
      scheduleBlocks: schedule.length,
      promotionsWithUsage: promotions.filter((p) => (Number(p.usageCount) || 0) > 0).length,
      cashAccounts: cashAccounts.length,
      totalBalance,
      openingBalanceTotal,
    },
    logs,
  };
}

export async function executeSuperAdminTransactionReset(
  safeUrl: string,
  apiKey: string,
  tenantId: string,
  input: SuperAdminResetRequestInput
) {
  const tid = sanitizeTenantId(tenantId);
  const [snapshot, configRows] = await Promise.all([
    pullStoreFromSupabase(safeUrl, apiKey, tid),
    selectSupabaseTable(
      safeUrl,
      apiKey,
      'mua_atelier_config',
      `id=eq.${encodeURIComponent(tid)}&select=*`
    ).catch(() => []),
  ]);

  const bookings = (snapshot.bookings || []) as Array<Record<string, unknown>>;
  const paymentTransactions = (snapshot.paymentTransactions || []) as Array<Record<string, unknown>>;
  const expenses = (snapshot.expenses || []) as Array<Record<string, unknown>>;
  const reviews = (snapshot.reviews || []) as Array<Record<string, unknown>>;
  const schedule = (snapshot.schedule || []) as Array<Record<string, unknown>>;
  const promotions = (snapshot.promotions || []) as Array<Record<string, unknown>>;
  const cashAccounts = (snapshot.cashAccounts || []) as Array<Record<string, unknown>>;

  const before = calcTotalBalanceServer(cashAccounts, paymentTransactions);

  const removedBookingIds = new Set<string>();
  const removedExpenseIds = new Set<string>();
  const removedTxIds = new Set<string>();

  if (input.mode === 'bulk') {
    if (input.resetBookings) {
      for (const b of bookings) if (b.id) removedBookingIds.add(String(b.id));
    }
    if (input.resetExpenses) {
      for (const e of expenses) if (e.id) removedExpenseIds.add(String(e.id));
    }
    if (input.resetPayments) {
      for (const tx of paymentTransactions) if (tx.id) removedTxIds.add(String(tx.id));
    }
  } else {
    for (const id of input.bookingIds || []) {
      const clean = String(id || '').trim();
      if (clean && bookings.some((b) => String(b.id) === clean)) removedBookingIds.add(clean);
    }
    for (const id of input.expenseIds || []) {
      const clean = String(id || '').trim();
      if (clean && expenses.some((e) => String(e.id) === clean)) removedExpenseIds.add(clean);
    }
    for (const id of input.paymentTransactionIds || []) {
      const clean = String(id || '').trim();
      if (clean && paymentTransactions.some((t) => String(t.id) === clean)) {
        removedTxIds.add(clean);
      }
    }
  }

  // Cascade bookings -> linked payments & linked cancellation refund expenses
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

  // Cascade expenses -> linked cash / reversal / refund transactions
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
      if (!removedBookingIds.has(bid)) {
        affectedBookingIdsByRemovedTx.add(bid);
      }
    }
  }

  const removedBookingCodes = bookings
    .filter((b) => b.id && removedBookingIds.has(String(b.id)))
    .map(collectBookingDisplayCode)
    .filter(Boolean)
    .slice(0, 60);
  const removedPaymentCodes = paymentTransactions
    .filter((t) => t.id && removedTxIds.has(String(t.id)))
    .map((t) => String(t.receiptCode || t.id || '').trim())
    .filter(Boolean)
    .slice(0, 60);
  const removedExpenseCodes = expenses
    .filter((e) => e.id && removedExpenseIds.has(String(e.id)))
    .map((e) => String(e.expenseCode || e.id || '').trim())
    .filter(Boolean)
    .slice(0, 60);

  const nextPayments = paymentTransactions.filter(
    (t) => !(t.id && removedTxIds.has(String(t.id)))
  );
  const nextExpenses = expenses.filter(
    (e) => !(e.id && removedExpenseIds.has(String(e.id)))
  );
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
      return {
        ...b,
        dpPaid: Math.max(0, Math.round(remainingVerifiedIn)),
      };
    });

  let promoUsageReset = 0;
  let nextPromotions = promotions;
  if (input.mode === 'bulk' && input.resetPromoUsage) {
    nextPromotions = promotions.map((p) => {
      if ((Number(p.usageCount) || 0) > 0) promoUsageReset += 1;
      return { ...p, usageCount: 0 };
    });
  } else if (removedBookingIds.size > 0 && promotions.length > 0) {
    const removedBookingsArr = bookings.filter((b) => b.id && removedBookingIds.has(String(b.id)));
    nextPromotions = promotions.map((p) => {
      const pid = String(p.id || '').trim();
      const pcode = String(p.code || '').trim().toUpperCase();
      let decremented = 0;
      for (const b of removedBookingsArr) {
        const bpId = String(b.promoId || b.appliedPromoId || '').trim();
        const bpCode = String(b.promoCode || '').trim().toUpperCase();
        if ((pid && bpId === pid) || (pcode && bpCode === pcode)) {
          decremented += 1;
        }
      }
      if (decremented > 0) {
        const cur = Number(p.usageCount) || 0;
        const nextVal = Math.max(0, cur - decremented);
        if (nextVal !== cur) promoUsageReset += 1;
        return { ...p, usageCount: nextVal };
      }
      return p;
    });
  }

  const nextReviews = input.mode === 'bulk' && input.resetReviews ? [] : reviews;
  const nextSchedule = input.mode === 'bulk' && input.resetSchedule ? [] : schedule;
  let cashAccountsResetToZero = 0;
  const nextCashAccounts = input.resetOpeningBalances
    ? cashAccounts.map((a) => {
        if ((Number(a.openingBalance) || 0) !== 0) cashAccountsResetToZero += 1;
        return { ...a, openingBalance: 0 };
      })
    : cashAccounts;

  const after = calcTotalBalanceServer(nextCashAccounts, nextPayments);

  const removedBookingsCount = bookings.length - nextBookings.length;
  const removedPaymentsCount = paymentTransactions.length - nextPayments.length;
  const removedExpensesCount = expenses.length - nextExpenses.length;
  const removedReviewsCount = reviews.length - nextReviews.length;
  const removedScheduleCount = schedule.length - nextSchedule.length;

  const scopeParts: string[] = [];
  if (input.mode === 'bulk') {
    if (input.resetBookings) scopeParts.push('Pesanan/Booking');
    if (input.resetPayments) scopeParts.push('Pembayaran & Kas');
    if (input.resetExpenses) scopeParts.push('Pengeluaran');
    if (input.resetPromoUsage) scopeParts.push('Kuota Promo');
    if (input.resetReviews) scopeParts.push('Ulasan');
    if (input.resetSchedule) scopeParts.push('Jadwal Blokir');
    if (input.resetOpeningBalances) scopeParts.push('Saldo Awal → Rp 0');
  } else {
    if ((input.bookingIds || []).length > 0) scopeParts.push('Pilihan Pesanan/Booking');
    if ((input.paymentTransactionIds || []).length > 0) scopeParts.push('Pilihan Pembayaran/Kas');
    if ((input.expenseIds || []).length > 0) scopeParts.push('Pilihan Pengeluaran');
    if (input.resetOpeningBalances) scopeParts.push('Saldo Awal → Rp 0');
  }

  const auditEntry = {
    id: `rst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    tenantId: tid,
    tenantName: String(input.tenantName || tid),
    resetType: input.mode,
    scopeLabel: scopeParts.length > 0 ? scopeParts.join(', ') : 'Reset Data Transaksi',
    reason: String(input.reason || 'Reset data uji coba oleh Super Admin').trim().slice(0, 500),
    performedBy: String(input.performedBy || 'Super Admin').trim().slice(0, 120),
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
      bookings: removedBookingCodes,
      payments: removedPaymentCodes,
      expenses: removedExpenseCodes,
    },
    balanceBefore: before.totalBalance,
    balanceAfter: after.totalBalance,
    resetOpeningBalances: Boolean(input.resetOpeningBalances),
  };

  if (removedBookingsCount > 0 || affectedBookingIdsByRemovedTx.size > 0) {
    await syncSupabaseTable(
      safeUrl,
      apiKey,
      'mua_bookings',
      nextBookings.map((b) => mapBookingToRow(b, tid)),
      'id',
      tid
    );
  }
  if (removedPaymentsCount > 0) {
    await syncSupabaseTable(
      safeUrl,
      apiKey,
      'mua_payment_transactions',
      nextPayments.map((t) => mapTxToRow(t, tid)),
      'id',
      tid
    );
  }
  if (removedReviewsCount > 0) {
    await syncSupabaseTable(
      safeUrl,
      apiKey,
      'mua_reviews',
      nextReviews.map((r) => mapReviewToRow(r, tid)),
      'id',
      tid
    );
  }
  if (removedScheduleCount > 0) {
    await syncSupabaseTable(
      safeUrl,
      apiKey,
      'mua_schedule_blocks',
      nextSchedule.map((s) => mapScheduleToRow(s, tid)),
      'tenant_id,date',
      tid,
      'date'
    );
  }
  if (input.resetOpeningBalances && cashAccountsResetToZero > 0) {
    await syncSupabaseTable(
      safeUrl,
      apiKey,
      'mua_cash_accounts',
      nextCashAccounts.map((a) => mapCashAccountToRow(a, tid)),
      'id',
      tid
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

  await upsertSupabaseRows(safeUrl, apiKey, 'mua_atelier_config', [
    {
      id: tid,
      tenant_id: tid,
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

  return {
    ok: true,
    auditEntry,
    balanceBefore: before.totalBalance,
    balanceAfter: after.totalBalance,
    remainingCounts: {
      bookings: nextBookings.length,
      paymentTransactions: nextPayments.length,
      expenses: nextExpenses.length,
      reviews: nextReviews.length,
      scheduleBlocks: nextSchedule.length,
    },
  };
}

