import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  getSupabaseCreds,
  readIntegrationConfig,
  writeIntegrationConfig,
  getEnvDiagnostics,
  validateSafeHttpsUrl,
  validateR2AccountId,
  validateR2BucketName,
  sanitizeFolder,
  getAllowedMimeExtension,
  getAllowedPublicMimeExtension,
  isValidWebpBinary,
  isValidImageBinary,
  executeR2Request,
  buildPublicMediaUrl,
  testSupabaseTables,
  pushStoreToSupabase,
  pullStoreFromSupabase,
  selectSupabaseTable,
  upsertSupabaseRows,
  deleteSupabaseByCol,
  mapBookingToRow,
  mapRowToBooking,
  mapReviewToRow,
  mapRowToCashAccount,
  mapTxToRow,
  mapRowToTx,
  testFonnteServerDevice,
  sendFonnteServerMessage,
  sendFonntePlatformMessage,
  normalizeServerPhone,
  sanitizeSafeDisplayUrl,
  sanitizeTenantId,
  normalizeTenantCode,
  getNextAvailableTenantCode,
  writeTenantCode,
  normalizeDomainHost,
  normalizeDomainsList,
  listTenantsFromDb,
  resolveTenantByRequest,
  resolveTenantMatchByRequest,
  type TenantMatchResult,
  mapTenantRecordToRow,
  resolveEffectiveFonnteToken,
  readPlatformServices,
  writePlatformServices,
  readAllTenantSubscriptionMeta,
  subscribeTenantToService,
  readPlatformBillingConfig,
  writePlatformBillingConfig,
  readPlatformDocumentTemplatesConfig,
  writePlatformDocumentTemplatesConfig,
  readPlatformSeoConfig,
  writePlatformSeoConfig,
  readSubscriptionOrders,
  createSubscriptionCheckoutOrder,
  submitSubscriptionOrderPayment,
  approveSubscriptionOrder,
  rejectSubscriptionOrder,
  readTenantSubscriptionContract,
  signTenantSubscriptionContract,
  signProviderSubscriptionOrderContract,
  listAllContractsForSuperAdmin,
  verifySuperAdminContract,
  rejectSuperAdminContract,
  DEFAULT_TENANT_RECORD,
  clearTenantRuntimeOverlay,
  getTenantResetAuditAndSummary,
  executeSuperAdminTransactionReset,
  type TenantServerRecord,
  type AtelierDbPayload,
} from './serverIntegrations.ts';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  renderMessageTemplate,
} from './src/lib/messageTemplates.ts';
import { getTodayDateStringInTz } from './src/lib/timezone.ts';
import {
  resolveTenantSeoMeta,
  buildTenantJsonLd,
  injectSeoIntoHtml,
  buildRobotsTxt,
  buildSitemapXml,
  type SeoInputProfile,
  type SeoInputHomepage,
} from './src/lib/seo.ts';
import {
  DEFAULT_CHANGELOG_ENTRIES,
  compareChangelogVersionsDesc,
} from './src/data/changelogData.ts';
import type {
  MessageTemplatesMap,
  ChangelogEntry,
  TenantDocumentTemplatesOverride,
} from './src/types/mua.ts';

type UserRole = 'Super Admin' | 'Owner' | 'Admin' | 'Client';

interface StoredUser {
  id: string;
  tenantId: string;
  username: string;
  email: string;
  name: string;
  role: UserRole;
  avatar?: string;
  whatsapp?: string;
  passwordHash: string;
  createdAt: string;
}

interface PublicUser {
  id: string;
  tenantId: string;
  username: string;
  email: string;
  name: string;
  role: UserRole;
  avatar?: string;
  whatsapp?: string;
  createdAt: string;
}

interface TokenPayload {
  sub: string;
  tenantId: string;
  role: UserRole;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
  resolvedTenant?: TenantServerRecord;
  effectiveTenantId?: string;
}

const VALID_ROLES: UserRole[] = ['Super Admin', 'Owner', 'Admin', 'Client'];
const SESSION_COOKIE_NAME = 'aura_session';

function getAuthSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return process.env.AUTH_SECRET;
  }
  // Ephemeral runtime secret when AUTH_SECRET env var is not configured (never written to disk)
  return crypto.randomBytes(32).toString('hex');
}

const TOKEN_SECRET = getAuthSecret();
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days session persistence

// Simple in-memory rate limit for auth attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_AUTH_ATTEMPTS = 15;
const AUTH_WINDOW_MS = 15 * 60 * 1000;

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < MAX_AUTH_ATTEMPTS;
}

function recordFailedAuthAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearAuthAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

// In-memory rate limit for public form submissions (bookings, reviews)
const publicSubmissionAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_PUBLIC_SUBMISSIONS = 20;
const PUBLIC_WINDOW_MS = 15 * 60 * 1000;

function checkPublicRateLimit(ip: string): boolean {
  const now = Date.now();
  if (publicSubmissionAttempts.size > 2000) {
    for (const [key, val] of publicSubmissionAttempts.entries()) {
      if (val.resetAt <= now) {
        publicSubmissionAttempts.delete(key);
      }
    }
  }
  const entry = publicSubmissionAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    publicSubmissionAttempts.set(ip, { count: 1, resetAt: now + PUBLIC_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_PUBLIC_SUBMISSIONS) {
    return false;
  }
  entry.count += 1;
  return true;
}

// --- FORGOT PASSWORD OTP HELPERS (5 min TTL, 60s cooldown, Fonnte Platform) ---
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_REQUESTS_PER_HOUR = 5;
const otpIpAttempts = new Map<string, { count: number; resetAt: number }>();

function checkOtpRequestIpRateLimit(ip: string): boolean {
  const now = Date.now();
  if (otpIpAttempts.size > 2000) {
    for (const [k, v] of otpIpAttempts.entries()) {
      if (v.resetAt <= now) otpIpAttempts.delete(k);
    }
  }
  const entry = otpIpAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    otpIpAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count += 1;
  return true;
}

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtpSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = crypto.createHmac('sha256', salt).update(value).digest('hex');
  return `${salt}:${digest}`;
}

function verifyOtpSecret(value: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, savedHex] = stored.split(':');
  if (!salt || !savedHex) return false;
  const actualHex = crypto.createHmac('sha256', salt).update(value).digest('hex');
  const a = Buffer.from(actualHex, 'hex');
  const b = Buffer.from(savedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function matchesUserIdentifier(u: StoredUser, rawIdentifier: string): boolean {
  const lower = rawIdentifier.trim().toLowerCase();
  if (!lower) return false;
  if (u.email.toLowerCase() === lower || u.username.toLowerCase() === lower) {
    return true;
  }
  const normInput = normalizeServerPhone(rawIdentifier);
  const normUser = normalizeServerPhone(u.whatsapp || '');
  return normInput.length >= 9 && normUser.length >= 9 && normInput === normUser;
}

function isMissingResetTableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /mua_password_resets/i.test(msg) && /does not exist|404|PGRST205|schema cache/i.test(msg);
}

async function markUserResetsUsed(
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

async function updateResetRowById(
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

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;
  // Support PBKDF2 hashes generated by Cloudflare Pages Web Crypto as well
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, saltHex, expectedHex] = parts;
    if (!saltHex || !expectedHex) return false;
    try {
      const salt = Buffer.from(saltHex, 'hex');
      const expected = Buffer.from(expectedHex, 'hex');
      const derived = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sanitizeUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    tenantId: sanitizeTenantId(user.tenantId),
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
    avatar: user.avatar,
    whatsapp: user.whatsapp,
    createdAt: user.createdAt,
  };
}

function mapUserRowToStoredUser(row: Record<string, unknown>): StoredUser {
  return {
    id: String(row.id || ''),
    tenantId: sanitizeTenantId(row.tenant_id),
    username: String(row.username || ''),
    email: String(row.email || ''),
    name: String(row.name || ''),
    role: (row.role as UserRole) || 'Client',
    avatar: row.avatar ? String(row.avatar) : undefined,
    whatsapp: row.whatsapp ? String(row.whatsapp) : undefined,
    passwordHash: String(row.password_hash || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapStoredUserToRow(user: StoredUser): Record<string, unknown> {
  return {
    id: user.id,
    tenant_id: sanitizeTenantId(user.tenantId),
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
    avatar: user.avatar || null,
    whatsapp: user.whatsapp || null,
    password_hash: user.passwordHash,
    created_at: user.createdAt,
  };
}

// Runtime in-memory Super Admin fallback ONLY when Supabase credentials are not configured AND SUPER_ADMIN_PASSWORD is explicitly set
function getFallbackSuperAdmin(): StoredUser | null {
  const superPassword = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
  if (!superPassword) return null;
  const superEmail = (process.env.SUPER_ADMIN_EMAIL || '64.iklas@gmail.com')
    .trim()
    .toLowerCase();
  return {
    id: 'user-super-admin-1',
    tenantId: 'default',
    username: 'iklas',
    email: superEmail,
    name: 'Iklas (Super Admin)',
    role: 'Super Admin',
    passwordHash: hashPassword(superPassword),
    createdAt: new Date().toISOString(),
  };
}
const fallbackAdminCache: StoredUser | null = getFallbackSuperAdmin();

async function ensureInitialSuperAdminInSupabase(
  safeUrl: string,
  serviceKey: string
): Promise<StoredUser[]> {
  const rows = await selectSupabaseTable(safeUrl, serviceKey, 'mua_users');
  const users = rows.map(mapUserRowToStoredUser);
  const superEmail = (process.env.SUPER_ADMIN_EMAIL || '64.iklas@gmail.com')
    .trim()
    .toLowerCase();
  const superPassword = (process.env.SUPER_ADMIN_PASSWORD || '').trim();

  const existingByEmail = users.find((u) => u.email.toLowerCase() === superEmail);
  if (!existingByEmail) {
    const hasAnySuperAdmin = users.some((u) => u.role === 'Super Admin');
    if ((!hasAnySuperAdmin || process.env.SUPER_ADMIN_EMAIL) && superPassword) {
      const initialAdmin: StoredUser = {
        id: 'user-super-admin-1',
        tenantId: 'default',
        username: 'iklas',
        email: superEmail,
        name: 'Iklas (Super Admin)',
        role: 'Super Admin',
        passwordHash: hashPassword(superPassword),
        createdAt: new Date().toISOString(),
      };
      await upsertSupabaseRows(safeUrl, serviceKey, 'mua_users', [
        mapStoredUserToRow(initialAdmin),
      ]);
      return [initialAdmin, ...users];
    }
  } else if (existingByEmail.role !== 'Super Admin') {
    existingByEmail.role = 'Super Admin';
    await upsertSupabaseRows(safeUrl, serviceKey, 'mua_users', [
      mapStoredUserToRow(existingByEmail),
    ]);
  }
  return users;
}

async function readUsersFromDb(tenantId?: string): Promise<StoredUser[]> {
  const creds = getSupabaseCreds();
  if (!creds) {
    if (tenantId && sanitizeTenantId(tenantId) !== 'default') return [];
    return fallbackAdminCache ? [fallbackAdminCache] : [];
  }
  const allUsers = await ensureInitialSuperAdminInSupabase(creds.url, creds.serviceKey);
  if (!tenantId) return allUsers;
  const tid = sanitizeTenantId(tenantId);
  return allUsers.filter((u) => sanitizeTenantId(u.tenantId) === tid);
}

async function findUserByIdFromDb(id: string): Promise<StoredUser | null> {
  const creds = getSupabaseCreds();
  if (!creds) {
    return fallbackAdminCache && id === fallbackAdminCache.id ? fallbackAdminCache : null;
  }
  const rows = await selectSupabaseTable(
    creds.url,
    creds.serviceKey,
    'mua_users',
    `id=eq.${encodeURIComponent(id)}&select=*`
  );
  return rows[0] ? mapUserRowToStoredUser(rows[0]) : null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function createAuthToken(user: StoredUser): string {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: user.id,
    tenantId: sanitizeTenantId(user.tenantId),
    role: user.role,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encodedPayload)
    .digest();
  return `${encodedPayload}.${base64UrlEncode(signature)}`;
}

function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', TOKEN_SECRET)
      .update(encodedPayload)
      .digest();
    const expectedEncodedSig = base64UrlEncode(expectedSig);

    const a = Buffer.from(encodedSig, 'utf8');
    const b = Buffer.from(expectedEncodedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as TokenPayload;
    if (!payload?.sub || !payload?.exp || payload.exp <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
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

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function isCrossSiteRequest(req: Request): boolean {
  const fetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  return fetchSite === 'cross-site';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAge = Math.floor(TOKEN_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const crossSite = https && isCrossSiteRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
    https ? 'Secure' : '',
    crossSite ? 'SameSite=None' : 'SameSite=Lax',
    crossSite ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(_req: Request, res: Response): void {
  const base = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  res.setHeader('Set-Cookie', [
    `${base}; SameSite=Lax`,
    `${base}; Secure; SameSite=Lax`,
    `${base}; Secure; SameSite=None`,
    `${base}; Secure; SameSite=None; Partitioned`,
  ]);
}

function extractTokenFromRequest(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (match && match[1]) {
    return { token: match[1].trim(), viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function hasValidCookieCsrf(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (String(req.headers['x-requested-with'] || '') === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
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

function getHeaderFirst(req: Request, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  return Array.isArray(raw) ? String(raw[0] || '') : String(raw || '');
}

async function resolveDomainTenantMatch(req: Request): Promise<TenantMatchResult> {
  const host = getHeaderFirst(req, 'x-forwarded-host') || String(req.headers.host || '');
  const slugOverride =
    (req.query?.tenant ? String(req.query.tenant) : '') || getHeaderFirst(req, 'x-tenant-slug');
  return resolveTenantMatchByRequest({
    host,
    slugOverride: slugOverride || undefined,
  });
}

async function resolveDomainTenant(req: Request): Promise<TenantServerRecord> {
  const match = await resolveDomainTenantMatch(req);
  return match.tenant;
}

function toPublicTenantSummary(t: TenantServerRecord) {
  return {
    id: t.id,
    tenantCode: normalizeTenantCode(t.tenantCode) || '01',
    slug: t.slug,
    name: t.name,
    primaryDomain: t.primaryDomain,
    domains: t.domains,
    status: t.status,
    plan: t.plan,
  };
}

async function resolveEffectiveTenant(
  req: Request,
  authUser?: StoredUser | null
): Promise<{
  domainTenant: TenantServerRecord;
  effectiveTenant: TenantServerRecord;
  effectiveTenantId: string;
  userMatchesDomain: boolean;
  domainMatch: TenantMatchResult;
  tenantExists: boolean;
  conflictingTenantHeader: boolean;
}> {
  const domainMatch = await resolveDomainTenantMatch(req);
  const domainTenant = domainMatch.tenant;
  const tenants = await listTenantsFromDb();
  const requestedTenantIdHeader = getHeaderFirst(req, 'x-tenant-id').trim();
  const explicitSlug =
    (req.query?.tenant ? String(req.query.tenant).trim() : '') ||
    getHeaderFirst(req, 'x-tenant-slug').trim();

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
    const userTid = sanitizeTenantId(authUser.tenantId);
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
      (domainTenant.id === userTid || (!explicitSlug && domainMatch.matchKind === 'platform_default' && userTid === 'default'));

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

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const { token, viaCookie } = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi login tidak ditemukan atau telah kedaluwarsa.' });
    return;
  }

  if (viaCookie && !hasValidCookieCsrf(req)) {
    res.status(403).json({ error: 'Permintaan lintas-situs tidak diizinkan.' });
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
    return;
  }

  try {
    const user = await findUserByIdFromDb(payload.sub);
    if (!user) {
      res.status(401).json({ error: 'Akun pengguna tidak lagi terdaftar.' });
      return;
    }

    const {
      effectiveTenant,
      effectiveTenantId,
      userMatchesDomain,
      domainMatch,
      tenantExists,
      conflictingTenantHeader,
    } = await resolveEffectiveTenant(req, user);
    if (user.role !== 'Super Admin') {
      if (!domainMatch.isRegistered) {
        res.status(403).json({
          error:
            'Domain atau tenant ini belum terdaftar. Hanya Super Admin yang dapat mengakses.',
        });
        return;
      }
      if (!tenantExists) {
        res.status(403).json({
          error: 'Akun Anda tidak lagi terdaftar pada tenant aktif.',
        });
        return;
      }
      if (conflictingTenantHeader || !userMatchesDomain) {
        res.status(403).json({
          error: 'Akun Anda tidak terdaftar untuk mengakses domain atau tenant ini.',
        });
        return;
      }
      if (effectiveTenant.status === 'suspended') {
        res.status(403).json({
          error: 'Akun bisnis ini sedang dinonaktifkan sementara oleh pengelola platform.',
        });
        return;
      }
    }

    req.authUser = user;
    req.authToken = token;
    req.resolvedTenant = effectiveTenant;
    req.effectiveTenantId = effectiveTenantId;
    next();
  } catch (err: unknown) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memverifikasi sesi ke database.',
    });
  }
}

function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: 'Anda tidak memiliki hak akses untuk tindakan ini.',
      });
      return;
    }
    next();
  };
}

async function tryResolveAuthUser(req: Request): Promise<StoredUser | null> {
  const { token } = extractTokenFromRequest(req);
  if (!token) return null;
  const payload = verifyAuthToken(token);
  if (!payload) return null;
  try {
    return await findUserByIdFromDb(payload.sub);
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '15mb' }));

  // --- AUTH ROUTES ---
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan login gagal. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const rawIdentifier =
      req.body?.identifier || req.body?.email || req.body?.username || '';
    const identifier = String(rawIdentifier).trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      res.status(400).json({
        error: 'Username/Email dan password wajib diisi.',
      });
      return;
    }

    try {
      const domainMatch = await resolveDomainTenantMatch(req);
      const domainTenant = domainMatch.tenant;
      const allUsers = await readUsersFromDb();

      // Super Admin may authenticate across any domain/tenant (including unregistered domains)
      const superAdminUser = allUsers.find(
        (u) =>
          u.role === 'Super Admin' &&
          (u.email.toLowerCase() === identifier ||
            u.username.toLowerCase() === identifier)
      );
      if (superAdminUser && verifyPassword(password, superAdminUser.passwordHash)) {
        clearAuthAttempts(clientIp);
        const token = createAuthToken(superAdminUser);
        setSessionCookie(req, res, token);
        res.json({
          token,
          user: sanitizeUser(superAdminUser),
        });
        return;
      }

      // Reject non-Super Admin login on unregistered domains or unknown ?tenant= slugs
      if (!domainMatch.isRegistered) {
        recordFailedAuthAttempt(clientIp);
        res.status(403).json({
          error: domainMatch.isUnknownSlug
            ? 'Tenant yang dituju tidak ditemukan. Hanya Super Admin yang dapat masuk.'
            : 'Domain ini belum terdaftar pada tenant mana pun. Hanya Super Admin yang dapat masuk.',
        });
        return;
      }

      const tenantUser = allUsers.find(
        (u) =>
          u.role !== 'Super Admin' &&
          sanitizeTenantId(u.tenantId) === domainTenant.id &&
          (u.email.toLowerCase() === identifier ||
            u.username.toLowerCase() === identifier)
      );

      if (!tenantUser || !verifyPassword(password, tenantUser.passwordHash)) {
        recordFailedAuthAttempt(clientIp);
        res.status(401).json({
          error: 'Username/Email atau password salah.',
        });
        return;
      }

      const tenants = await listTenantsFromDb();
      const userTid = sanitizeTenantId(tenantUser.tenantId);
      const userTenant = tenants.find((t) => t.id === userTid);
      if (!userTenant && userTid !== 'default') {
        recordFailedAuthAttempt(clientIp);
        res.status(403).json({
          error: 'Akun Anda tidak lagi terdaftar pada tenant aktif.',
        });
        return;
      }
      if (userTenant && userTenant.status === 'suspended') {
        res.status(403).json({
          error: 'Akun bisnis ini sedang dinonaktifkan sementara oleh pengelola platform.',
        });
        return;
      }

      clearAuthAttempts(clientIp);
      const token = createAuthToken(tenantUser);
      setSessionCookie(req, res, token);
      res.json({
        token,
        user: sanitizeUser(tenantUser),
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menghubungi database pengguna.',
      });
    }
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan pendaftaran. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({
        error:
          'Database Supabase belum terhubung di server (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY belum diatur). Pendaftaran akun dinonaktifkan sampai database aktif.',
      });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const username = normalizeUsername(String(req.body?.username || ''));
    const email = String(req.body?.email || '').trim().toLowerCase();
    const whatsappRaw = String(req.body?.whatsapp || '').trim();
    const normalizedWhatsapp = whatsappRaw ? normalizeServerPhone(whatsappRaw) : '';
    const password = String(req.body?.password || '');

    if (name.length < 2) {
      res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!isValidUsername(username)) {
      res.status(400).json({
        error:
          'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.',
      });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }
    if (normalizedWhatsapp.length < 9 || normalizedWhatsapp.length > 16) {
      res.status(400).json({ error: 'Nomor WhatsApp aktif wajib diisi (9–16 digit).' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password minimal 6 karakter.' });
      return;
    }

    try {
      const domainMatch = await resolveDomainTenantMatch(req);
      if (!domainMatch.isRegistered) {
        res.status(403).json({
          error: 'Domain atau tenant ini belum terdaftar. Pendaftaran tidak diizinkan.',
        });
        return;
      }
      const domainTenant = domainMatch.tenant;
      if (domainTenant.status === 'suspended') {
        res.status(403).json({
          error: 'Pendaftaran pada layanan ini sedang dinonaktifkan sementara.',
        });
        return;
      }

      const configRows = await selectSupabaseTable(
        creds.url,
        creds.serviceKey,
        'mua_atelier_config',
        `id=eq.${encodeURIComponent(domainTenant.id)}&select=homepage_config`
      ).catch(() => []);
      const hpCfg =
        configRows[0]?.homepage_config && typeof configRows[0].homepage_config === 'object'
          ? (configRows[0].homepage_config as Record<string, unknown>)
          : {};
      if (hpCfg.showClientAuth !== true) {
        res.status(403).json({
          error: 'Pendaftaran akun client sedang dinonaktifkan.',
        });
        return;
      }

      const tenantUsers = await readUsersFromDb(domainTenant.id);
      if (tenantUsers.some((u) => u.email.toLowerCase() === email)) {
        res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
        return;
      }
      if (tenantUsers.some((u) => u.username.toLowerCase() === username)) {
        res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
        return;
      }

      const newUser: StoredUser = {
        id: `user-${crypto.randomUUID()}`,
        tenantId: domainTenant.id,
        username,
        email,
        name,
        role: 'Client',
        whatsapp: normalizedWhatsapp,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };

      await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_users', [
        mapStoredUserToRow(newUser),
      ]);

      const token = createAuthToken(newUser);
      setSessionCookie(req, res, token);
      res.status(201).json({
        token,
        user: sanitizeUser(newUser),
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan akun ke database.',
      });
    }
  });

  // --- FORGOT PASSWORD OTP (ALL ROLES, FONNTE PLATFORM, 5 MIN TTL) ---
  app.post('/api/auth/forgot-password/request', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const clientIp = req.ip || 'unknown';
    if (!checkOtpRequestIpRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan kode OTP. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({
        error: 'Database Supabase belum terhubung di server.',
      });
      return;
    }
    if (!process.env.FONNTE_API_TOKEN?.trim()) {
      res.status(503).json({
        error: 'Layanan WhatsApp OTP Platform (FONNTE_API_TOKEN) belum dikonfigurasi oleh pengelola platform.',
      });
      return;
    }

    const rawIdentifier = String(
      req.body?.identifier || req.body?.email || req.body?.username || ''
    ).trim();
    if (!rawIdentifier || rawIdentifier.length > 160) {
      res.status(400).json({ error: 'Email, username, atau nomor WhatsApp wajib diisi.' });
      return;
    }

    const uniformPayload = {
      ok: true,
      message:
        'Jika akun terdaftar dan memiliki nomor WhatsApp aktif, kode OTP 6 digit telah dikirim. Kode berlaku 5 menit.',
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    };

    try {
      const domainMatch = await resolveDomainTenantMatch(req);
      const allUsers = await readUsersFromDb();

      // Super Admin may reset from any domain; other roles strictly scoped to registered domain tenant
      let matchedUser: StoredUser | undefined = allUsers.find(
        (u) => u.role === 'Super Admin' && matchesUserIdentifier(u, rawIdentifier)
      );
      if (!matchedUser && domainMatch.isRegistered) {
        matchedUser = allUsers.find(
          (u) =>
            u.role !== 'Super Admin' &&
            sanitizeTenantId(u.tenantId) === domainMatch.tenant.id &&
            matchesUserIdentifier(u, rawIdentifier)
        );
      }

      if (!matchedUser) {
        res.json(uniformPayload);
        return;
      }

      const targetPhone = normalizeServerPhone(matchedUser.whatsapp || '');
      if (targetPhone.length < 9 || targetPhone.length > 16) {
        res.json(uniformPayload);
        return;
      }

      // Check cooldown & hourly cap
      const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recentRows = await selectSupabaseTable(
        creds.url,
        creds.serviceKey,
        'mua_password_resets',
        `user_id=eq.${encodeURIComponent(matchedUser.id)}&created_at=gte.${encodeURIComponent(oneHourAgoIso)}&order=created_at.desc&limit=10`
      );

      if (recentRows.length >= OTP_MAX_REQUESTS_PER_HOUR) {
        res.json(uniformPayload);
        return;
      }

      const latest = recentRows[0];
      if (latest?.created_at) {
        const lastCreatedMs = Date.parse(String(latest.created_at));
        if (Number.isFinite(lastCreatedMs) && Date.now() - lastCreatedMs < OTP_COOLDOWN_MS) {
          res.json(uniformPayload);
          return;
        }
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresIso = new Date(nowMs + OTP_TTL_MS).toISOString();
      const otpCode = generateOtpCode();
      const resetId = `pwdreset-${crypto.randomUUID()}`;

      await markUserResetsUsed(creds.url, creds.serviceKey, matchedUser.id, nowIso);
      await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_password_resets', [
        {
          id: resetId,
          user_id: matchedUser.id,
          tenant_id: sanitizeTenantId(matchedUser.tenantId),
          otp_hash: hashOtpSecret(otpCode),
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

      const sendRes = await sendFonntePlatformMessage(targetPhone, waMsg);
      if (!sendRes.status) {
        await updateResetRowById(creds.url, creds.serviceKey, resetId, {
          used_at: new Date().toISOString(),
        }).catch(() => {});
        console.warn('[forgot-password] Fonnte Platform send failed:', sendRes.message);
      }

      res.json(uniformPayload);
    } catch (err: unknown) {
      if (isMissingResetTableError(err)) {
        res.status(503).json({
          error:
            'Tabel mua_password_resets belum tersedia di Supabase. Jalankan SQL migrasi terbaru terlebih dahulu.',
        });
        return;
      }
      res.status(502).json({
        error: 'Gagal memproses permintaan OTP reset kata sandi.',
      });
    }
  });

  app.post('/api/auth/forgot-password/verify', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
      return;
    }

    const rawIdentifier = String(req.body?.identifier || '').trim();
    const otp = String(req.body?.otp || '').replace(/\s+/g, '');

    if (!rawIdentifier || !/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Masukkan email/username dan 6 digit kode OTP yang valid.' });
      return;
    }

    try {
      const domainMatch = await resolveDomainTenantMatch(req);
      const allUsers = await readUsersFromDb();

      let matchedUser: StoredUser | undefined = allUsers.find(
        (u) => u.role === 'Super Admin' && matchesUserIdentifier(u, rawIdentifier)
      );
      if (!matchedUser && domainMatch.isRegistered) {
        matchedUser = allUsers.find(
          (u) =>
            u.role !== 'Super Admin' &&
            sanitizeTenantId(u.tenantId) === domainMatch.tenant.id &&
            matchesUserIdentifier(u, rawIdentifier)
        );
      }

      if (!matchedUser) {
        recordFailedAuthAttempt(clientIp);
        res.status(400).json({ error: 'Kode OTP tidak valid atau sudah kedaluwarsa.' });
        return;
      }

      const activeRows = await selectSupabaseTable(
        creds.url,
        creds.serviceKey,
        'mua_password_resets',
        `user_id=eq.${encodeURIComponent(matchedUser.id)}&used_at=is.null&order=created_at.desc&limit=1`
      );
      const row = activeRows[0];
      if (!row || !row.id) {
        recordFailedAuthAttempt(clientIp);
        res.status(400).json({ error: 'Kode OTP tidak valid atau sudah kedaluwarsa.' });
        return;
      }

      const nowMs = Date.now();
      const expiresMs = Date.parse(String(row.expires_at || ''));
      const attempts = Number(row.attempts || 0);
      if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
        await updateResetRowById(creds.url, creds.serviceKey, String(row.id), {
          used_at: new Date(nowMs).toISOString(),
        }).catch(() => {});
        recordFailedAuthAttempt(clientIp);
        res.status(400).json({ error: 'Kode OTP sudah kedaluwarsa. Silakan minta kode baru.' });
        return;
      }

      if (attempts >= OTP_MAX_ATTEMPTS) {
        await updateResetRowById(creds.url, creds.serviceKey, String(row.id), {
          used_at: new Date(nowMs).toISOString(),
        }).catch(() => {});
        res.status(400).json({
          error: 'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.',
        });
        return;
      }

      if (!verifyOtpSecret(otp, String(row.otp_hash || ''))) {
        const nextAttempts = attempts + 1;
        await updateResetRowById(creds.url, creds.serviceKey, String(row.id), {
          attempts: nextAttempts,
          ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { used_at: new Date(nowMs).toISOString() } : {}),
        }).catch(() => {});
        recordFailedAuthAttempt(clientIp);
        res.status(400).json({
          error:
            nextAttempts >= OTP_MAX_ATTEMPTS
              ? 'Kode OTP hangus karena 5 kali salah. Silakan minta kode OTP baru.'
              : `Kode OTP tidak sesuai. Sisa percobaan: ${OTP_MAX_ATTEMPTS - nextAttempts}.`,
        });
        return;
      }

      const resetToken = crypto.randomBytes(24).toString('base64url');
      const nextExpiresIso = new Date(nowMs + OTP_TTL_MS).toISOString();
      await updateResetRowById(creds.url, creds.serviceKey, String(row.id), {
        reset_token_hash: hashOtpSecret(resetToken),
        verified_at: new Date(nowMs).toISOString(),
        expires_at: nextExpiresIso,
      });

      clearAuthAttempts(clientIp);
      res.json({
        ok: true,
        resetToken,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      });
    } catch (err: unknown) {
      if (isMissingResetTableError(err)) {
        res.status(503).json({
          error:
            'Tabel mua_password_resets belum tersedia di Supabase. Jalankan SQL migrasi terbaru terlebih dahulu.',
        });
        return;
      }
      res.status(502).json({ error: 'Gagal memverifikasi kode OTP.' });
    }
  });

  app.post('/api/auth/forgot-password/reset', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
      return;
    }

    const rawIdentifier = String(req.body?.identifier || '').trim();
    const resetToken = String(req.body?.resetToken || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!rawIdentifier || !resetToken) {
      res.status(400).json({ error: 'Sesi verifikasi OTP tidak valid.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }

    try {
      const domainMatch = await resolveDomainTenantMatch(req);
      const allUsers = await readUsersFromDb();

      let matchedUser: StoredUser | undefined = allUsers.find(
        (u) => u.role === 'Super Admin' && matchesUserIdentifier(u, rawIdentifier)
      );
      if (!matchedUser && domainMatch.isRegistered) {
        matchedUser = allUsers.find(
          (u) =>
            u.role !== 'Super Admin' &&
            sanitizeTenantId(u.tenantId) === domainMatch.tenant.id &&
            matchesUserIdentifier(u, rawIdentifier)
        );
      }

      if (!matchedUser) {
        recordFailedAuthAttempt(clientIp);
        res.status(400).json({ error: 'Sesi reset kata sandi tidak valid atau sudah kedaluwarsa.' });
        return;
      }

      const activeRows = await selectSupabaseTable(
        creds.url,
        creds.serviceKey,
        'mua_password_resets',
        `user_id=eq.${encodeURIComponent(matchedUser.id)}&used_at=is.null&verified_at=not.is.null&order=created_at.desc&limit=1`
      );
      const row = activeRows[0];
      if (!row || !row.id || !row.reset_token_hash) {
        recordFailedAuthAttempt(clientIp);
        res.status(400).json({ error: 'Sesi reset kata sandi tidak valid atau sudah kedaluwarsa.' });
        return;
      }

      const nowMs = Date.now();
      const expiresMs = Date.parse(String(row.expires_at || ''));
      if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
        await updateResetRowById(creds.url, creds.serviceKey, String(row.id), {
          used_at: new Date(nowMs).toISOString(),
        }).catch(() => {});
        res.status(400).json({ error: 'Sesi reset sudah kedaluwarsa. Silakan ulangi dari awal.' });
        return;
      }

      if (!verifyOtpSecret(resetToken, String(row.reset_token_hash))) {
        recordFailedAuthAttempt(clientIp);
        res.status(400).json({ error: 'Token reset kata sandi tidak valid.' });
        return;
      }

      matchedUser.passwordHash = hashPassword(newPassword);
      await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_users', [
        mapStoredUserToRow(matchedUser),
      ]);
      await markUserResetsUsed(creds.url, creds.serviceKey, matchedUser.id, new Date(nowMs).toISOString());

      clearAuthAttempts(clientIp);
      res.json({
        ok: true,
        message: 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.',
      });
    } catch (err: unknown) {
      if (isMissingResetTableError(err)) {
        res.status(503).json({
          error:
            'Tabel mua_password_resets belum tersedia di Supabase. Jalankan SQL migrasi terbaru terlebih dahulu.',
        });
        return;
      }
      res.status(502).json({ error: 'Gagal memperbarui kata sandi.' });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      user: sanitizeUser(req.authUser!),
      token: req.authToken,
    });
  });

  app.post(
    '/api/auth/change-password',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({
          error: 'Database Supabase belum terhubung. Perubahan password wajib melalui database.',
        });
        return;
      }

      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');

      if (!currentPassword || !newPassword) {
        res.status(400).json({ error: 'Password lama dan password baru wajib diisi.' });
        return;
      }
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
        return;
      }

      try {
        const target = await findUserByIdFromDb(req.authUser!.id);
        if (!target) {
          res.status(404).json({ error: 'Akun tidak ditemukan.' });
          return;
        }

        if (!verifyPassword(currentPassword, target.passwordHash)) {
          res.status(401).json({ error: 'Password saat ini tidak sesuai.' });
          return;
        }

        target.passwordHash = hashPassword(newPassword);
        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_users', [
          mapStoredUserToRow(target),
        ]);
        res.json({ ok: true, message: 'Password berhasil diperbarui.' });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memperbarui password di database.',
        });
      }
    }
  );

  app.post(
    '/api/auth/profile',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({
          error: 'Database Supabase belum terhubung. Perubahan profil wajib melalui database.',
        });
        return;
      }

      const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;
      const avatar = req.body?.avatar !== undefined ? String(req.body.avatar).trim() : undefined;
      const whatsappRaw =
        req.body?.whatsapp !== undefined ? String(req.body.whatsapp).trim() : undefined;

      try {
        const target = await findUserByIdFromDb(req.authUser!.id);
        if (!target) {
          res.status(404).json({ error: 'Akun tidak ditemukan.' });
          return;
        }

        if (
          req.body?.username !== undefined &&
          normalizeUsername(String(req.body.username)) !== target.username
        ) {
          res.status(403).json({ error: 'Username tidak diperbolehkan untuk diganti.' });
          return;
        }

        if (
          req.body?.email !== undefined &&
          String(req.body.email).trim().toLowerCase() !== target.email.toLowerCase()
        ) {
          res.status(403).json({ error: 'Email tidak diperbolehkan untuk diganti.' });
          return;
        }

        if (name !== undefined) {
          if (name.length < 2) {
            res.status(400).json({ error: 'Nama minimal 2 karakter.' });
            return;
          }
          target.name = name;
        }

        if (whatsappRaw !== undefined) {
          if (whatsappRaw.length > 0) {
            const cleaned = whatsappRaw.replace(/[\s\-()]/g, '');
            if (!/^\+?[0-9]{8,16}$/.test(cleaned)) {
              res.status(400).json({
                error: 'Format nomor WhatsApp tidak valid (gunakan 8-16 digit angka).',
              });
              return;
            }
            target.whatsapp = cleaned;
          } else {
            target.whatsapp = '';
          }
        }

        if (avatar !== undefined) {
          const trimmedAvatar = avatar.trim();
          if (trimmedAvatar.length === 0) {
            target.avatar = '';
          } else {
            const safeAvatar = sanitizeSafeDisplayUrl(trimmedAvatar);
            if (!safeAvatar) {
              res.status(400).json({
                error: 'URL foto profil tidak valid. Gunakan HTTPS/HTTP atau gambar PNG/JPG/WebP/GIF.',
              });
              return;
            }
            target.avatar = safeAvatar;
          }
        }

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_users', [
          mapStoredUserToRow(target),
        ]);
        res.json({ ok: true, user: sanitizeUser(target), message: 'Profil berhasil diperbarui.' });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memperbarui profil di database.',
        });
      }
    }
  );

  // --- USER & ROLE MANAGEMENT ROUTES (Super Admin & Owner only, scoped by effectiveTenantId) ---
  app.get(
    '/api/users',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const caller = req.authUser!;
        const scopeAll = caller.role === 'Super Admin' && req.query.scope === 'all';
        const tid = req.effectiveTenantId || 'default';
        const users = scopeAll ? await readUsersFromDb() : await readUsersFromDb(tid);
        res.json({ users: users.map(sanitizeUser) });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal membaca daftar pengguna dari database.',
        });
      }
    }
  );

  app.post(
    '/api/users',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({
          error: 'Database Supabase belum terhubung di server.',
        });
        return;
      }

      const caller = req.authUser!;
      let targetTid = req.effectiveTenantId || sanitizeTenantId(caller.tenantId);
      const name = String(req.body?.name || '').trim();
      const username = normalizeUsername(String(req.body?.username || ''));
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const role = req.body?.role as UserRole;

      if (!VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'Role tidak valid.' });
        return;
      }

      if (caller.role === 'Owner' && (role === 'Super Admin' || role === 'Owner')) {
        res.status(403).json({
          error: 'Role Owner hanya dapat membuat akun Admin atau Client.',
        });
        return;
      }

      if (name.length < 2) {
        res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
        return;
      }
      if (!isValidUsername(username)) {
        res.status(400).json({
          error:
            'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.',
        });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Format email tidak valid.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Password minimal 6 karakter.' });
        return;
      }

      try {
        if (caller.role === 'Super Admin' && req.body?.tenantId !== undefined && role !== 'Super Admin') {
          const requestedTid = sanitizeTenantId(String(req.body.tenantId || ''));
          const allTenants = await listTenantsFromDb();
          const matchedTenant = allTenants.find((t) => t.id === requestedTid);
          if (!matchedTenant) {
            res.status(400).json({ error: 'Tenant tujuan tidak ditemukan atau tidak valid.' });
            return;
          }
          targetTid = matchedTenant.id;
        } else if (role === 'Super Admin') {
          targetTid = 'default';
        }

        const tenantUsers = await readUsersFromDb(targetTid);
        if (tenantUsers.some((u) => u.email.toLowerCase() === email)) {
          res.status(409).json({ error: 'Email tersebut sudah terdaftar di tenant ini.' });
          return;
        }
        if (tenantUsers.some((u) => u.username.toLowerCase() === username)) {
          res.status(409).json({ error: 'Username tersebut sudah digunakan di tenant ini.' });
          return;
        }

        const newUser: StoredUser = {
          id: `user-${crypto.randomUUID()}`,
          tenantId: role === 'Super Admin' ? 'default' : targetTid,
          username,
          email,
          name,
          role,
          passwordHash: hashPassword(password),
          createdAt: new Date().toISOString(),
        };

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_users', [
          mapStoredUserToRow(newUser),
        ]);
        res.status(201).json({ user: sanitizeUser(newUser) });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal menambah pengguna ke database.',
        });
      }
    }
  );

  app.patch(
    '/api/users/:id',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
        return;
      }

      const caller = req.authUser!;
      const tid = req.effectiveTenantId || sanitizeTenantId(caller.tenantId);
      const targetId = String(req.params.id);

      try {
        const allUsers = await readUsersFromDb();
        const target = allUsers.find(
          (u) => u.id === targetId && (caller.role === 'Super Admin' || sanitizeTenantId(u.tenantId) === tid)
        );

        if (!target) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }

        const targetTid = sanitizeTenantId(target.tenantId);
        const tenantUsers = allUsers.filter((u) => sanitizeTenantId(u.tenantId) === targetTid);

        if (
          caller.role === 'Owner' &&
          (target.role === 'Super Admin' || target.role === 'Owner')
        ) {
          res.status(403).json({
            error: 'Owner tidak diizinkan mengubah akun Super Admin atau Owner.',
          });
          return;
        }

        if (req.body?.role !== undefined) {
          const nextRole = req.body.role as UserRole;
          if (!VALID_ROLES.includes(nextRole)) {
            res.status(400).json({ error: 'Role tidak valid.' });
            return;
          }
          if (
            caller.role === 'Owner' &&
            (nextRole === 'Super Admin' || nextRole === 'Owner')
          ) {
            res.status(403).json({
              error: 'Owner tidak dapat menetapkan role Super Admin atau Owner.',
            });
            return;
          }
          if (target.id === caller.id && nextRole !== caller.role) {
            res.status(400).json({
              error: 'Anda tidak dapat menurunkan role akun Anda sendiri.',
            });
            return;
          }
          if (target.role === 'Super Admin' && nextRole !== 'Super Admin') {
            const superAdminCount = allUsers.filter((u) => u.role === 'Super Admin').length;
            if (superAdminCount <= 1) {
              res.status(400).json({
                error: 'Harus selalu ada minimal satu akun Super Admin.',
              });
              return;
            }
          }
          target.role = nextRole;
          if (nextRole === 'Super Admin') {
            target.tenantId = 'default';
          }
        }

        if (caller.role === 'Super Admin' && req.body?.tenantId !== undefined && target.role !== 'Super Admin') {
          const requestedTid = sanitizeTenantId(String(req.body.tenantId || ''));
          const allTenants = await listTenantsFromDb();
          const matchedTenant = allTenants.find((t) => t.id === requestedTid);
          if (!matchedTenant) {
            res.status(400).json({ error: 'Tenant tujuan tidak ditemukan atau tidak valid.' });
            return;
          }
          const destUsers = allUsers.filter(
            (u) => u.id !== target.id && sanitizeTenantId(u.tenantId) === matchedTenant.id
          );
          const effectiveEmail =
            req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : target.email.toLowerCase();
          const effectiveUsername =
            req.body?.username !== undefined
              ? normalizeUsername(String(req.body.username))
              : target.username.toLowerCase();
          if (destUsers.some((u) => u.email.toLowerCase() === effectiveEmail)) {
            res.status(409).json({ error: 'Email akun sudah terdaftar di tenant tujuan.' });
            return;
          }
          if (destUsers.some((u) => u.username.toLowerCase() === effectiveUsername)) {
            res.status(409).json({ error: 'Username akun sudah digunakan di tenant tujuan.' });
            return;
          }
          target.tenantId = matchedTenant.id;
        }

        if (req.body?.name !== undefined) {
          const name = String(req.body.name).trim();
          if (name.length < 2) {
            res.status(400).json({ error: 'Nama minimal 2 karakter.' });
            return;
          }
          target.name = name;
        }

        const effectiveCheckTid = sanitizeTenantId(target.tenantId);
        const effectiveTenantUsers = allUsers.filter(
          (u) => sanitizeTenantId(u.tenantId) === effectiveCheckTid
        );

        if (req.body?.username !== undefined) {
          const username = normalizeUsername(String(req.body.username));
          if (!isValidUsername(username)) {
            res.status(400).json({ error: 'Format username tidak valid.' });
            return;
          }
          if (
            effectiveTenantUsers.some(
              (u) => u.id !== target.id && u.username.toLowerCase() === username
            )
          ) {
            res.status(409).json({ error: 'Username sudah digunakan akun lain.' });
            return;
          }
          target.username = username;
        }

        if (req.body?.email !== undefined) {
          const email = String(req.body.email).trim().toLowerCase();
          if (!isValidEmail(email)) {
            res.status(400).json({ error: 'Format email tidak valid.' });
            return;
          }
          if (
            effectiveTenantUsers.some(
              (u) => u.id !== target.id && u.email.toLowerCase() === email
            )
          ) {
            res.status(409).json({ error: 'Email sudah digunakan akun lain.' });
            return;
          }
          target.email = email;
        }

        if (req.body?.password !== undefined && String(req.body.password).length > 0) {
          const newPassword = String(req.body.password);
          if (newPassword.length < 6) {
            res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
            return;
          }
          target.passwordHash = hashPassword(newPassword);
        }

        if (req.body?.avatar !== undefined) {
          const trimmedAvatar = String(req.body.avatar).trim();
          if (trimmedAvatar.length === 0) {
            target.avatar = '';
          } else {
            const safeAvatar = sanitizeSafeDisplayUrl(trimmedAvatar);
            if (!safeAvatar) {
              res.status(400).json({
                error: 'URL foto profil tidak valid. Gunakan HTTPS/HTTP atau gambar PNG/JPG/WebP/GIF.',
              });
              return;
            }
            target.avatar = safeAvatar;
          }
        }

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_users', [
          mapStoredUserToRow(target),
        ]);
        res.json({ user: sanitizeUser(target) });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memperbarui pengguna di database.',
        });
      }
    }
  );

  app.delete(
    '/api/users/:id',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
        return;
      }

      const caller = req.authUser!;
      const tid = req.effectiveTenantId || sanitizeTenantId(caller.tenantId);
      const targetId = String(req.params.id);

      try {
        const allUsers = await readUsersFromDb();
        const target = allUsers.find(
          (u) => u.id === targetId && (caller.role === 'Super Admin' || sanitizeTenantId(u.tenantId) === tid)
        );

        if (!target) {
          res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
          return;
        }

        if (target.id === caller.id) {
          res.status(400).json({
            error: 'Anda tidak dapat menghapus akun Anda sendiri.',
          });
          return;
        }

        if (
          caller.role === 'Owner' &&
          (target.role === 'Super Admin' || target.role === 'Owner')
        ) {
          res.status(403).json({
            error: 'Owner tidak diizinkan menghapus akun Super Admin atau Owner.',
          });
          return;
        }

        if (target.role === 'Super Admin') {
          const superAdminCount = allUsers.filter((u) => u.role === 'Super Admin').length;
          if (superAdminCount <= 1) {
            res.status(400).json({
              error: 'Tidak dapat menghapus Super Admin terakhir.',
            });
            return;
          }
        }

        await deleteSupabaseByCol(creds.url, creds.serviceKey, 'mua_users', 'id', target.id);
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal menghapus pengguna dari database.',
        });
      }
    }
  );

  // --- TENANT & MULTI-DOMAIN MANAGEMENT ROUTES ---
  app.get('/api/tenant/resolve', async (req: Request, res: Response) => {
    try {
      const tenant = await resolveDomainTenant(req);
      res.json({ tenant: toPublicTenantSummary(tenant) });
    } catch {
      res.json({ tenant: toPublicTenantSummary(DEFAULT_TENANT_RECORD) });
    }
  });

  app.get(
    '/api/tenants',
    requireAuth,
    requireRole(['Super Admin']),
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const [tenants, subMeta] = await Promise.all([
          listTenantsFromDb(),
          readAllTenantSubscriptionMeta(),
        ]);
        const enriched = tenants.map((t) => {
          const m = subMeta[t.id];
          return m
            ? {
                ...t,
                plan: m.plan || t.plan,
                subscriptionExpiresAt: m.expiresAt,
              }
            : t;
        });
        res.json({ tenants: enriched });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal membaca daftar tenant.',
        });
      }
    }
  );

  app.post(
    '/api/tenants',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({
          error: 'Database Supabase belum terhubung di server.',
        });
        return;
      }

      const name = String(req.body?.name || '').trim().slice(0, 120);
      const rawSlug = String(req.body?.slug || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);

      if (name.length < 2) {
        res.status(400).json({ error: 'Nama tenant / bisnis minimal 2 karakter.' });
        return;
      }
      if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(rawSlug) || rawSlug === 'default') {
        res.status(400).json({
          error: 'Slug tenant harus 2-48 karakter huruf kecil/angka/tanda hubung dan bukan "default".',
        });
        return;
      }

      const domains = normalizeDomainsList(req.body?.domains);
      const primaryDomainInput = req.body?.primaryDomain
        ? normalizeDomainHost(String(req.body.primaryDomain))
        : '';
      if (req.body?.primaryDomain && !primaryDomainInput) {
        res.status(400).json({ error: 'Format primary domain tidak valid (contoh: bisnisanda.com).' });
        return;
      }
      if (primaryDomainInput && !domains.includes(primaryDomainInput)) {
        domains.unshift(primaryDomainInput);
      }

      const requestedTenantCode =
        req.body?.tenantCode !== undefined ? normalizeTenantCode(req.body.tenantCode) : '';
      if (
        req.body?.tenantCode !== undefined &&
        String(req.body.tenantCode).trim() !== '' &&
        !/^[A-Z0-9]{2,6}$/.test(requestedTenantCode)
      ) {
        res.status(400).json({
          error: 'Kode tenant harus 2-6 karakter angka atau huruf (contoh: 02).',
        });
        return;
      }

      const plan = String(req.body?.plan || 'pro').trim().slice(0, 40) || 'pro';
      const status: 'active' | 'suspended' =
        req.body?.status === 'suspended' ? 'suspended' : 'active';
      const ownerEmail = req.body?.ownerEmail
        ? String(req.body.ownerEmail).trim().toLowerCase().slice(0, 120)
        : undefined;
      const notes = req.body?.notes ? String(req.body.notes).trim().slice(0, 500) : undefined;

      // Optional initial Owner account creation payload
      const ownerUsernameRaw = String(req.body?.ownerUsername || '').trim();
      const ownerPasswordRaw = String(req.body?.ownerPassword || '');
      const ownerNameRaw = String(req.body?.ownerName || '').trim();
      const shouldSeedOwner = Boolean(ownerUsernameRaw || ownerPasswordRaw);

      if (shouldSeedOwner) {
        const normOwnerUser = normalizeUsername(ownerUsernameRaw);
        if (!isValidUsername(normOwnerUser)) {
          res.status(400).json({ error: 'Username akun Owner tidak valid (min 3 karakter).' });
          return;
        }
        if (!ownerEmail || !isValidEmail(ownerEmail)) {
          res.status(400).json({ error: 'Email Owner valid wajib diisi saat membuat akun Owner.' });
          return;
        }
        if (ownerPasswordRaw.length < 6) {
          res.status(400).json({ error: 'Password akun Owner minimal 6 karakter.' });
          return;
        }
      }

      try {
        const existing = await listTenantsFromDb();
        if (existing.some((t) => t.id === rawSlug || t.slug === rawSlug)) {
          res.status(409).json({ error: `Slug tenant "${rawSlug}" sudah digunakan.` });
          return;
        }
        if (requestedTenantCode) {
          const codeConflict = existing.find(
            (t) => normalizeTenantCode(t.tenantCode) === requestedTenantCode
          );
          if (codeConflict) {
            res.status(409).json({
              error: `Kode tenant "${requestedTenantCode}" sudah dipakai oleh tenant "${codeConflict.name}".`,
            });
            return;
          }
        }
        for (const d of domains) {
          const conflictTenant = existing.find((t) => t.domains.includes(d) || t.primaryDomain === d);
          if (conflictTenant) {
            res.status(409).json({
              error: `Domain "${d}" sudah terhubung ke tenant "${conflictTenant.name}".`,
            });
            return;
          }
        }

        const resolvedTenantCode =
          requestedTenantCode ||
          getNextAvailableTenantCode(existing.map((t) => t.tenantCode || ''));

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

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_tenants', [
          mapTenantRecordToRow(newTenant),
        ]);
        await writeTenantCode(newTenant.id, resolvedTenantCode);

        // Seed studio default atelier config row
        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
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

        let createdOwner: PublicUser | undefined;
        if (shouldSeedOwner && ownerEmail) {
          const normOwnerUser = normalizeUsername(ownerUsernameRaw);
          const ownerUser: StoredUser = {
            id: `user-${crypto.randomUUID()}`,
            tenantId: newTenant.id,
            username: normOwnerUser,
            email: ownerEmail,
            name: ownerNameRaw.length >= 2 ? ownerNameRaw : `Owner ${newTenant.name}`,
            role: 'Owner',
            passwordHash: hashPassword(ownerPasswordRaw),
            createdAt: nowIso,
          };
          await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_users', [
            mapStoredUserToRow(ownerUser),
          ]);
          createdOwner = sanitizeUser(ownerUser);
        }

        res.status(201).json({
          tenant: newTenant,
          ownerUser: createdOwner,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal membuat tenant baru.',
        });
      }
    }
  );

  app.patch(
    '/api/tenants/:id',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
        return;
      }

      const targetId = sanitizeTenantId(req.params.id);
      try {
        const existing = await listTenantsFromDb();
        const target = existing.find((t) => t.id === targetId);
        if (!target) {
          res.status(404).json({ error: 'Tenant tidak ditemukan.' });
          return;
        }

        const nextName =
          req.body?.name !== undefined
            ? String(req.body.name).trim().slice(0, 120)
            : target.name;
        if (nextName.length < 2) {
          res.status(400).json({ error: 'Nama bisnis minimal 2 karakter.' });
          return;
        }

        const nextDomains =
          req.body?.domains !== undefined ? normalizeDomainsList(req.body.domains) : [...target.domains];
        let nextPrimary =
          req.body?.primaryDomain !== undefined
            ? normalizeDomainHost(String(req.body.primaryDomain)) || undefined
            : target.primaryDomain;
        if (req.body?.primaryDomain && !nextPrimary) {
          res.status(400).json({ error: 'Format primary domain tidak valid.' });
          return;
        }
        if (nextPrimary && !nextDomains.includes(nextPrimary)) {
          nextDomains.unshift(nextPrimary);
        }

        for (const d of nextDomains) {
          const conflictTenant = existing.find(
            (t) => t.id !== targetId && (t.domains.includes(d) || t.primaryDomain === d)
          );
          if (conflictTenant) {
            res.status(409).json({
              error: `Domain "${d}" sudah dipakai oleh tenant "${conflictTenant.name}".`,
            });
            return;
          }
        }

        let nextTenantCode = normalizeTenantCode(target.tenantCode) || (targetId === 'default' ? '01' : '02');
        if (req.body?.tenantCode !== undefined) {
          const requestedCode = normalizeTenantCode(req.body.tenantCode);
          if (!requestedCode || !/^[A-Z0-9]{2,6}$/.test(requestedCode)) {
            res.status(400).json({
              error: 'Kode tenant harus 2-6 karakter angka atau huruf (contoh: 01, 02).',
            });
            return;
          }
          const codeConflict = existing.find(
            (t) => t.id !== targetId && normalizeTenantCode(t.tenantCode) === requestedCode
          );
          if (codeConflict) {
            res.status(409).json({
              error: `Kode tenant "${requestedCode}" sudah dipakai oleh tenant "${codeConflict.name}".`,
            });
            return;
          }
          nextTenantCode = requestedCode;
        }

        const nextStatus: 'active' | 'suspended' =
          targetId === 'default'
            ? 'active'
            : req.body?.status === 'suspended'
            ? 'suspended'
            : req.body?.status === 'active'
            ? 'active'
            : target.status;

        const updated: TenantServerRecord = {
          ...target,
          tenantCode: nextTenantCode,
          name: nextName,
          domains: nextDomains,
          primaryDomain: nextPrimary || nextDomains[0] || undefined,
          status: nextStatus,
          plan: req.body?.plan !== undefined ? String(req.body.plan).trim().slice(0, 40) || 'pro' : target.plan,
          ownerEmail:
            req.body?.ownerEmail !== undefined
              ? String(req.body.ownerEmail).trim().toLowerCase().slice(0, 120) || undefined
              : target.ownerEmail,
          notes:
            req.body?.notes !== undefined
              ? String(req.body.notes).trim().slice(0, 500) || undefined
              : target.notes,
          updatedAt: new Date().toISOString(),
        };

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_tenants', [
          mapTenantRecordToRow(updated),
        ]);
        await writeTenantCode(targetId, nextTenantCode);
        res.json({ tenant: updated });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memperbarui tenant.',
        });
      }
    }
  );

  app.delete(
    '/api/tenants/:id',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
        return;
      }

      const targetId = sanitizeTenantId(req.params.id);
      if (targetId === 'default') {
        res.status(400).json({ error: 'Tenant utama (default) tidak dapat dihapus.' });
        return;
      }

      try {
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
          await deleteSupabaseByCol(creds.url, creds.serviceKey, table, 'tenant_id', targetId);
        }

        // Delete non-Super Admin users belonging strictly to the deleted tenant
        const delUsersRes = await fetch(
          `${creds.url}/rest/v1/mua_users?tenant_id=eq.${encodeURIComponent(targetId)}&role=neq.${encodeURIComponent('Super Admin')}`,
          {
            method: 'DELETE',
            headers: {
              apikey: creds.serviceKey,
              Authorization: `Bearer ${creds.serviceKey}`,
            },
          }
        );
        if (!delUsersRes.ok) {
          const errText = await delUsersRes.text();
          throw new Error(`Gagal menghapus user tenant (HTTP ${delUsersRes.status}): ${errText.slice(0, 160)}`);
        }

        await deleteSupabaseByCol(creds.url, creds.serviceKey, 'mua_atelier_config', 'id', targetId);
        await deleteSupabaseByCol(creds.url, creds.serviceKey, 'mua_atelier_config', 'tenant_id', targetId);
        await deleteSupabaseByCol(creds.url, creds.serviceKey, 'mua_tenants', 'id', targetId);
        clearTenantRuntimeOverlay(targetId);

        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal menghapus tenant.',
        });
      }
    }
  );

  // --- PLATFORM SUBSCRIPTION SERVICES & TENANT SUBSCRIBE ROUTES ---

  app.get(
    '/api/platform/services',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const tid = req.effectiveTenantId || 'default';
        const [services, tenants, subMeta, allOrders, platformBilling, contractMeta] =
          await Promise.all([
            readPlatformServices(),
            listTenantsFromDb(),
            readAllTenantSubscriptionMeta(),
            readSubscriptionOrders(),
            readPlatformBillingConfig(),
            readTenantSubscriptionContract(tid),
          ]);
        const baseTenant =
          tenants.find((t) => t.id === tid) || {
            ...DEFAULT_TENANT_RECORD,
            id: tid,
            slug: tid,
          };
        const m = subMeta[tid];
        res.json({
          services,
          currentTenant: {
            ...baseTenant,
            plan: m?.plan || baseTenant.plan,
            subscriptionExpiresAt: m?.expiresAt,
          },
          subscriptionMeta: m || null,
          tenantOrders: allOrders.filter((o) => o.tenantId === tid),
          platformBilling,
          contractMeta,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memuat layanan langganan platform.',
        });
      }
    }
  );

  app.put(
    '/api/platform/services',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      if (!Array.isArray(req.body?.services)) {
        res.status(400).json({ error: 'Format daftar layanan (services) tidak valid.' });
        return;
      }
      try {
        const services = await writePlatformServices(req.body.services);
        res.json({ services });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal menyimpan layanan langganan platform.',
        });
      }
    }
  );

  app.post(
    '/api/tenant/subscribe',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const serviceId = String(req.body?.serviceId || '').trim();
      if (!serviceId) {
        res.status(400).json({ error: 'ID layanan langganan wajib dipilih.' });
        return;
      }
      const targetTenantId =
        typeof req.body?.tenantId === 'string' && req.body.tenantId.trim()
          ? sanitizeTenantId(req.body.tenantId)
          : req.effectiveTenantId || 'default';
      try {
        const result = await subscribeTenantToService(targetTenantId, serviceId);
        res.json({
          ok: true,
          tenant: {
            ...result.tenant,
            subscriptionExpiresAt: result.subscription.expiresAt,
          },
          subscriptionMeta: result.subscription,
        });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal mengaktifkan langganan tenant.',
        });
      }
    }
  );

  app.post(
    '/api/tenant/subscription-checkout',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const serviceId = String(req.body?.serviceId || '').trim();
      if (!serviceId) {
        res.status(400).json({ error: 'Pilih paket layanan yang ingin dibeli.' });
        return;
      }
      const rawMethod = String(req.body?.paymentMethod || 'transfer_bank');
      const paymentMethod =
        rawMethod === 'qris'
          ? 'qris'
          : rawMethod === 'virtual_account'
          ? 'virtual_account'
          : 'transfer_bank';
      const targetTenantId =
        req.authUser?.role === 'Super Admin' &&
        typeof req.body?.tenantId === 'string' &&
        req.body.tenantId.trim()
          ? sanitizeTenantId(req.body.tenantId)
          : req.effectiveTenantId || 'default';

      try {
        const order = await createSubscriptionCheckoutOrder({
          tenantId: targetTenantId,
          serviceId,
          billingCycle:
            req.body?.billingCycle === 'yearly'
              ? 'yearly'
              : req.body?.billingCycle === 'monthly'
              ? 'monthly'
              : undefined,
          durationCount:
            req.body?.durationCount !== undefined ? Number(req.body.durationCount) : undefined,
          paymentPlan: req.body?.paymentPlan === 'dp' ? 'dp' : 'full',
          paymentMethod,
          paymentBankName:
            typeof req.body?.paymentBankName === 'string' ? req.body.paymentBankName : undefined,
          paymentSenderName:
            typeof req.body?.paymentSenderName === 'string' ? req.body.paymentSenderName : undefined,
          paymentReceiptUrl:
            typeof req.body?.paymentReceiptUrl === 'string' ? req.body.paymentReceiptUrl : undefined,
          paymentNotes:
            typeof req.body?.paymentNotes === 'string' ? req.body.paymentNotes : undefined,
          submittedByEmail: req.authUser?.email,
          submittedByName: req.authUser?.name,
        });
        res.status(201).json({ ok: true, order });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal membuat checkout langganan.',
        });
      }
    }
  );

  app.post(
    '/api/tenant/subscription-orders/:id/confirm-payment',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const orderId = String(req.params.id || '').trim();
      const rawMethod = String(req.body?.paymentMethod || '');
      const paymentMethod =
        rawMethod === 'qris'
          ? 'qris'
          : rawMethod === 'virtual_account'
          ? 'virtual_account'
          : rawMethod === 'transfer_bank'
          ? 'transfer_bank'
          : undefined;

      try {
        const order = await submitSubscriptionOrderPayment({
          orderId,
          tenantId: req.effectiveTenantId || 'default',
          isSuperAdmin: req.authUser?.role === 'Super Admin',
          paymentPlan:
            req.body?.paymentPlan === 'dp'
              ? 'dp'
              : req.body?.paymentPlan === 'full'
              ? 'full'
              : undefined,
          paymentMethod,
          paymentBankName:
            typeof req.body?.paymentBankName === 'string' ? req.body.paymentBankName : undefined,
          paymentSenderName:
            typeof req.body?.paymentSenderName === 'string' ? req.body.paymentSenderName : undefined,
          paymentReceiptUrl:
            typeof req.body?.paymentReceiptUrl === 'string' ? req.body.paymentReceiptUrl : undefined,
          paymentNotes:
            typeof req.body?.paymentNotes === 'string' ? req.body.paymentNotes : undefined,
        });
        res.json({ ok: true, order });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal mengirim bukti pembayaran.',
        });
      }
    }
  );

  app.post(
    '/api/tenant/subscription-contract/sign',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const targetTenantId =
        req.authUser?.role === 'Super Admin' &&
        typeof req.body?.tenantId === 'string' &&
        req.body.tenantId.trim()
          ? sanitizeTenantId(req.body.tenantId)
          : req.effectiveTenantId || 'default';
      try {
        const result = await signTenantSubscriptionContract({
          tenantId: targetTenantId,
          isSuperAdmin: req.authUser?.role === 'Super Admin',
          orderId: typeof req.body?.orderId === 'string' ? req.body.orderId : undefined,
          contractNumber:
            typeof req.body?.contractNumber === 'string' ? req.body.contractNumber : undefined,
          ownerName: String(req.body?.ownerName || ''),
          businessName: String(req.body?.businessName || ''),
          businessField:
            typeof req.body?.businessField === 'string' ? req.body.businessField : undefined,
          whatsappNumber:
            typeof req.body?.whatsappNumber === 'string' ? req.body.whatsappNumber : undefined,
          clientSignatureDataUrl: String(req.body?.clientSignatureDataUrl || ''),
          signedByName: req.authUser?.name,
        });
        res.json({ ok: true, contract: result.contract, order: result.order || null });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal menyimpan tanda tangan kontrak.',
        });
      }
    }
  );

  app.get(
    '/api/super-admin/subscription-orders',
    requireAuth,
    requireRole(['Super Admin']),
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const [orders, platformBilling] = await Promise.all([
          readSubscriptionOrders(),
          readPlatformBillingConfig(),
        ]);
        res.json({ orders, platformBilling });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memuat daftar tagihan langganan.',
        });
      }
    }
  );

  app.put(
    '/api/super-admin/platform-billing',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const platformBilling = await writePlatformBillingConfig({
          bankName: typeof req.body?.bankName === 'string' ? req.body.bankName : undefined,
          accountNumber:
            typeof req.body?.accountNumber === 'string' ? req.body.accountNumber : undefined,
          accountHolder:
            typeof req.body?.accountHolder === 'string' ? req.body.accountHolder : undefined,
          qrisImageUrl:
            typeof req.body?.qrisImageUrl === 'string' ? req.body.qrisImageUrl : undefined,
          qrisNote: typeof req.body?.qrisNote === 'string' ? req.body.qrisNote : undefined,
          whatsappContact:
            typeof req.body?.whatsappContact === 'string' ? req.body.whatsappContact : undefined,
          dpPercentage:
            req.body?.dpPercentage !== undefined ? Number(req.body.dpPercentage) : undefined,
          trialDays:
            req.body?.trialDays !== undefined ? Number(req.body.trialDays) : undefined,
          providerName:
            typeof req.body?.providerName === 'string' ? req.body.providerName : undefined,
          providerTagline:
            typeof req.body?.providerTagline === 'string' ? req.body.providerTagline : undefined,
          providerSignatureDataUrl:
            typeof req.body?.providerSignatureDataUrl === 'string'
              ? req.body.providerSignatureDataUrl
              : undefined,
        });
        res.json({ ok: true, platformBilling });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan rekening platform.',
        });
      }
    }
  );

  app.get(
    '/api/super-admin/seo',
    requireAuth,
    requireRole(['Super Admin']),
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const platformSeo = await readPlatformSeoConfig();
        res.json({ platformSeo });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memuat pengaturan SEO default platform.',
        });
      }
    }
  );

  app.put(
    '/api/super-admin/seo',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const platformSeo = await writePlatformSeoConfig(
          {
            defaultOgImage:
              typeof req.body?.defaultOgImage === 'string' ? req.body.defaultOgImage : '',
            defaultTitleSuffix:
              typeof req.body?.defaultTitleSuffix === 'string' ? req.body.defaultTitleSuffix : '',
          },
          req.authUser?.name || req.authUser?.email || 'Super Admin'
        );
        res.json({ ok: true, platformSeo });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan SEO default platform.',
        });
      }
    }
  );

  app.get('/api/platform/document-templates', async (_req: Request, res: Response) => {
    try {
      const documentTemplates = await readPlatformDocumentTemplatesConfig();
      res.json({ documentTemplates });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal memuat template dokumen platform.',
      });
    }
  });

  app.put(
    '/api/super-admin/document-templates',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const documentTemplates = await writePlatformDocumentTemplatesConfig(
          req.body,
          req.authUser?.name || req.authUser?.email || 'Super Admin'
        );
        res.json({ ok: true, documentTemplates });
      } catch (err: unknown) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan template dokumen global platform.',
        });
      }
    }
  );

  app.post(
    '/api/super-admin/subscription-orders/:id/sign-contract',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const orderId = String(req.params.id || '').trim();
      try {
        const order = await signProviderSubscriptionOrderContract({
          orderId,
          providerSignatureDataUrl: String(req.body?.providerSignatureDataUrl || ''),
          providerSignedByName: req.authUser?.name || 'Media Creative Digital',
        });
        res.json({ ok: true, order });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal menyimpan tanda tangan penyedia layanan.',
        });
      }
    }
  );

  app.get(
    '/api/super-admin/contracts',
    requireAuth,
    requireRole(['Super Admin']),
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await listAllContractsForSuperAdmin();
        res.json(result);
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memuat daftar kontrak tenant.',
        });
      }
    }
  );

  app.post(
    '/api/super-admin/contracts/:key/verify',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const key = decodeURIComponent(String(req.params.key || '').trim());
      try {
        const contract = await verifySuperAdminContract({
          key,
          verifiedByName: req.authUser?.name || 'Super Admin',
          verificationNotes:
            typeof req.body?.verificationNotes === 'string'
              ? req.body.verificationNotes
              : undefined,
          providerSignatureDataUrl:
            typeof req.body?.providerSignatureDataUrl === 'string'
              ? req.body.providerSignatureDataUrl
              : undefined,
        });
        res.json({ ok: true, contract });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal memverifikasi kontrak.',
        });
      }
    }
  );

  app.post(
    '/api/super-admin/contracts/:key/reject',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const key = decodeURIComponent(String(req.params.key || '').trim());
      try {
        const contract = await rejectSuperAdminContract({
          key,
          reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        });
        res.json({ ok: true, contract });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal menolak kontrak.',
        });
      }
    }
  );

  app.post(
    '/api/super-admin/subscription-orders/:id/approve',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const orderId = String(req.params.id || '').trim();
      try {
        const result = await approveSubscriptionOrder({
          orderId,
          confirmedByName: req.authUser?.name || 'Super Admin',
        });
        res.json({
          ok: true,
          order: result.order,
          tenant: {
            ...result.tenant,
            subscriptionExpiresAt: result.subscription.expiresAt,
          },
          subscriptionMeta: result.subscription,
        });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal mengonfirmasi pembayaran langganan.',
        });
      }
    }
  );

  app.post(
    '/api/super-admin/subscription-orders/:id/reject',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const orderId = String(req.params.id || '').trim();
      try {
        const order = await rejectSubscriptionOrder({
          orderId,
          reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        });
        res.json({ ok: true, order });
      } catch (err: unknown) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Gagal menolak konfirmasi pembayaran.',
        });
      }
    }
  );

  // --- PERSISTENT DATABASE STORE ROUTES (DIRECT SUPABASE ONLY) ---

  const isCrRefundExpenseRecord = (exp?: Record<string, unknown> | null): boolean => {
    if (!exp) return false;
    return (
      Boolean(exp.isCancellationRefund) ||
      String(exp.expenseCode || '').trim().toUpperCase().startsWith('CR')
    );
  };

  const buildLinkedExpenseTxId = (expenseId: string): string => `tx_exp_${expenseId}`;

  const deleteSupabaseTxByIdAndTenant = async (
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

  const buildPaidExpenseCashTx = (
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
      receiptUrl: sanitizeSafeDisplayUrl(exp.receiptUrl, { allowPdfDataUrl: false }),
      submittedBy: exp.submittedBy ? String(exp.submittedBy) : undefined,
      verifiedBy: exp.paidBy ? String(exp.paidBy) : exp.approvedBy ? String(exp.approvedBy) : undefined,
      verifiedAt: exp.paidAt ? String(exp.paidAt) : nowIso,
      createdAt: String(existingTx?.createdAt || exp.paidAt || exp.createdAt || nowIso),
    };
  };

  const buildReversalExpenseTxId = (expenseId: string): string => `tx_exp_rev_${expenseId}`;

  const buildReversalExpenseCashTx = (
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

  const syncPaidExpensesToLedger = async (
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
      selectSupabaseTable(safeUrl, serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
      selectSupabaseTable(safeUrl, serviceKey, 'mua_payment_transactions', 'select=id,receipt_code').catch(() => []),
      selectSupabaseTable(safeUrl, serviceKey, 'mua_payment_transactions', tenantFilter).catch(() => []),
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
          // Preserve original cash-out tx permanently and emit balanced reversal cash-in tx
          desiredTxIds.add(origTxId);
          const revTxId = buildReversalExpenseTxId(expId);
          desiredTxIds.add(revTxId);
          const existingRevTx = existingTxById.get(revTxId);
          if (!existingRevTx) {
            const revBuilt = buildReversalExpenseCashTx(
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

      const built = buildPaidExpenseCashTx(exp, cashAccounts, existingTx, usedReceiptCodes, nowIso);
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

      if (hasChanged) {
        toUpsert.push(built);
      }
    }

    if (toUpsert.length > 0) {
      await upsertSupabaseRows(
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
        await deleteSupabaseTxByIdAndTenant(safeUrl, serviceKey, delId, tid);
        deletedExpenseTxIds.push(delId);
      }
    }

    return { syncedExpenseTxs: toUpsert, deletedExpenseTxIds };
  };

  app.get('/api/store/bootstrap', async (req: Request, res: Response) => {
    const authUser = await tryResolveAuthUser(req);
    const { effectiveTenant, effectiveTenantId, userMatchesDomain } = await resolveEffectiveTenant(
      req,
      authUser
    );
    const isStaff = Boolean(
      authUser &&
        ['Super Admin', 'Owner', 'Admin'].includes(authUser.role) &&
        userMatchesDomain
    );
    const isClient = Boolean(authUser && authUser.role === 'Client' && userMatchesDomain);
    const tenantSummary = toPublicTenantSummary(effectiveTenant);

    if (effectiveTenant.status === 'suspended' && authUser?.role !== 'Super Admin') {
      res.json({
        roleScope: 'public',
        databaseConnected: false,
        tenantSuspended: true,
        tenant: tenantSummary,
        databaseError: 'Akun bisnis ini sedang dinonaktifkan sementara oleh pengelola platform.',
        appVersion: 'V1.0.12',
        data: {},
      });
      return;
    }

    const isSuperAdminCaller = authUser?.role === 'Super Admin';
    const creds = getSupabaseCreds();
    if (!creds) {
      const [rawCfg, globalDocumentTemplates, platformSeo] = await Promise.all([
        readIntegrationConfig(effectiveTenantId),
        readPlatformDocumentTemplatesConfig(),
        readPlatformSeoConfig(),
      ]);
      res.json({
        roleScope: isStaff ? 'staff' : isClient ? 'client' : 'public',
        databaseConnected: false,
        tenant: tenantSummary,
        databaseError: isSuperAdminCaller
          ? 'Database Supabase belum terhubung di server (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY belum diatur).'
          : 'Layanan sedang disiapkan. Silakan coba beberapa saat lagi.',
        appVersion: 'V1.0.12',
        globalDocumentTemplates,
        platformSeo,
        tenantDocumentTemplatesOverride: rawCfg.documentTemplatesOverride,
        data: {},
        ...(isStaff && rawCfg
          ? {
              integrations: {
                ...rawCfg,
                supabaseUrl: isSuperAdminCaller ? rawCfg.supabaseUrl : '',
                supabaseAnonKey: isSuperAdminCaller ? rawCfg.supabaseAnonKey : '',
                r2AccountId: isSuperAdminCaller ? rawCfg.r2AccountId : '',
                r2BucketName: isSuperAdminCaller ? rawCfg.r2BucketName : '',
                r2PublicDomain: isSuperAdminCaller ? rawCfg.r2PublicDomain : '',
              },
            }
          : {}),
      });
      return;
    }

    try {
      const [db, integrations, globalDocumentTemplates, platformSeo] = await Promise.all([
        pullStoreFromSupabase(creds.url, creds.serviceKey, effectiveTenantId),
        readIntegrationConfig(effectiveTenantId),
        readPlatformDocumentTemplatesConfig(),
        readPlatformSeoConfig(),
      ]);

      const allBookings = Array.isArray(db.bookings)
        ? (db.bookings as Array<Record<string, unknown>>)
        : [];

      const publicReviews = Array.isArray(db.reviews)
        ? (db.reviews as Array<Record<string, unknown>>).filter(
            (r) => isStaff || r.isPublished !== false
          )
        : [];

      const activePublicPromotions = Array.isArray(db.promotions)
        ? (db.promotions as Array<Record<string, unknown>>).filter(
            (p) => p.isActive !== false
          )
        : [];

      const latestBuiltInVersion = DEFAULT_CHANGELOG_ENTRIES[0]?.version || 'V1.0.14';
      const storedTopVersion =
        Array.isArray(integrations.changelogs) && integrations.changelogs[0]?.version
          ? String(integrations.changelogs[0].version).trim()
          : '';
      const appVersion =
        storedTopVersion &&
        compareChangelogVersionsDesc(storedTopVersion, latestBuiltInVersion) <= 0
          ? storedTopVersion
          : latestBuiltInVersion;

      if (isStaff) {
        // Automatic idempotent backfill for historical paid Claim Expenses missing linked cash ledger entries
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
            const { syncedExpenseTxs } = await syncPaidExpensesToLedger(
              creds.url,
              creds.serviceKey,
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
              db.paymentTransactions = merged;
            }
          }
        } catch (backfillErr) {
          console.error('[Expense Ledger Backfill]', backfillErr);
        }

        res.json({
          roleScope: 'staff',
          databaseConnected: true,
          tenant: tenantSummary,
          appVersion,
          globalDocumentTemplates,
          platformSeo,
          tenantDocumentTemplatesOverride: integrations.documentTemplatesOverride,
          data: db,
          integrations: {
            supabaseUrl: isSuperAdminCaller ? integrations.supabaseUrl : '',
            supabaseAnonKey: isSuperAdminCaller ? integrations.supabaseAnonKey : '',
            supabaseSyncEnabled: integrations.supabaseSyncEnabled,
            r2AccountId: isSuperAdminCaller ? integrations.r2AccountId : '',
            r2BucketName: isSuperAdminCaller ? integrations.r2BucketName : '',
            r2PublicDomain: isSuperAdminCaller ? integrations.r2PublicDomain : '',
            autoSendConfirmation: integrations.autoSendConfirmation,
            autoSendReminderH3: integrations.autoSendReminderH3,
            autoSendReminderH1: integrations.autoSendReminderH1,
            messageTemplates: integrations.messageTemplates,
            documentTemplatesOverride: integrations.documentTemplatesOverride,
            changelogs: integrations.changelogs,
            hasTenantFonnteToken: integrations.hasTenantFonnteToken,
            tenantFonnteTokenMasked: integrations.tenantFonnteTokenMasked,
            hasProviderFonnteToken: integrations.hasProviderFonnteToken,
            fonnteTokenSource: integrations.fonnteTokenSource,
          },
        });
        return;
      }

      const clientBookings = isClient
        ? allBookings.filter(
            (b) =>
              String(b.clientEmail || '').trim().toLowerCase() ===
              authUser!.email.toLowerCase()
          )
        : [];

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

      res.json({
        roleScope: isClient ? 'client' : 'public',
        databaseConnected: true,
        tenant: tenantSummary,
        appVersion,
        globalDocumentTemplates,
        platformSeo,
        tenantDocumentTemplatesOverride: integrations.documentTemplatesOverride,
        data: {
          packages: db.packages || [],
          portfolio: db.portfolio || [],
          reviews: publicReviews,
          schedule: db.schedule || [],
          profile: db.profile,
          homepageConfig: db.homepageConfig,
          serviceCategories: db.serviceCategories || [],
          eventTypes: db.eventTypes || [],
          addons: Array.isArray(db.addons) ? db.addons : [],
          promotions: activePublicPromotions,
          cashAccounts: publicBankAccounts,
          bookings: isClient ? clientBookings : undefined,
          bookedSlots,
          liveBookingProofs,
          updatedAt: db.updatedAt,
        },
      });
    } catch (err: unknown) {
      res.status(502).json({
        roleScope: isStaff ? 'staff' : isClient ? 'client' : 'public',
        databaseConnected: false,
        tenant: tenantSummary,
        databaseError:
          err instanceof Error ? err.message : 'Gagal membaca data dari database Supabase.',
        data: {},
      });
    }
  });

  app.put(
    '/api/store/sync',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Partial<AtelierDbPayload>;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Payload database tidak valid.' });
        return;
      }

      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({
          error:
            req.authUser?.role === 'Super Admin'
              ? 'Database Supabase belum terhubung di server (SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY belum diatur). Perubahan tidak dapat disimpan.'
              : 'Layanan penyimpanan data sedang tidak tersedia. Perubahan tidak dapat disimpan.',
        });
        return;
      }

      const patch: Partial<AtelierDbPayload> = {};
      if (Array.isArray(body.packages)) patch.packages = body.packages;
      if (Array.isArray(body.portfolio)) patch.portfolio = body.portfolio;
      if (Array.isArray(body.reviews)) patch.reviews = body.reviews;
      if (Array.isArray(body.bookings)) patch.bookings = body.bookings;
      if (Array.isArray(body.schedule)) patch.schedule = body.schedule;
      if (body.profile && typeof body.profile === 'object') patch.profile = body.profile;
      if (body.homepageConfig && typeof body.homepageConfig === 'object') {
        patch.homepageConfig = body.homepageConfig;
      }
      if (Array.isArray(body.cashAccounts)) patch.cashAccounts = body.cashAccounts;
      if (Array.isArray(body.paymentTransactions)) {
        patch.paymentTransactions = body.paymentTransactions;
      }
      if (Array.isArray(body.promotions)) patch.promotions = body.promotions;
      if (Array.isArray(body.serviceCategories)) {
        patch.serviceCategories = body.serviceCategories;
      }
      if (Array.isArray(body.eventTypes)) {
        patch.eventTypes = body.eventTypes;
      }
      if (Array.isArray(body.addons)) {
        const seenAddonIds = new Set<string>();
        patch.addons = body.addons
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

      const tid = req.effectiveTenantId || 'default';
      try {
        if (Array.isArray(body.expenses)) {
          const isApprover =
            req.authUser?.role === 'Owner' || req.authUser?.role === 'Super Admin';

          const existingRows = await selectSupabaseTable(
            creds.url,
            creds.serviceKey,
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

          const sanitizeExpenseItem = (
            raw: unknown,
            prev?: Record<string, unknown>
          ): Record<string, unknown> | null => {
            if (!raw || typeof raw !== 'object') return null;
            const e = raw as Record<string, unknown>;
            const id = String(e.id || `exp-${Date.now()}`).trim().slice(0, 80);
            if (!id) return null;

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

            const receiptUrl = sanitizeSafeDisplayUrl(e.receiptUrl, { allowPdfDataUrl: true });
            const createdAt =
              typeof prev?.createdAt === 'string' && prev.createdAt
                ? prev.createdAt
                : typeof e.createdAt === 'string' && e.createdAt
                  ? e.createdAt.slice(0, 40)
                  : new Date().toISOString();

            const prevIsRefund = Boolean(prev?.isCancellationRefund);
            // Once soft-deleted, keep the record permanently immutable for audit trail
            if (prev && prev.status === 'deleted') {
              return prev;
            }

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
              // Admin may soft-delete their own pending/rejected non-CR expense
              const canAdminSoftDelete =
                !prevIsRefund &&
                Boolean(prev) &&
                (prevStatus === 'pending' || prevStatus === 'rejected') &&
                validStatus === 'deleted';
              if (canAdminSoftDelete && prev) {
                return {
                  ...prev,
                  status: 'deleted',
                  deletedBy: String(req.authUser?.name || 'Admin').slice(0, 120),
                  deletedAt: new Date().toISOString(),
                  deletedReason: e.deletedReason
                    ? String(e.deletedReason).trim().slice(0, 500)
                    : undefined,
                };
              }
              const forcedStatus = prev ? prevStatus : 'pending';
              return {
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
                status: forcedStatus,
                receiptUrl: prevIsRefund ? (prev?.receiptUrl ? String(prev.receiptUrl) : undefined) : receiptUrl,
                submittedBy: String(
                  prev?.submittedBy || req.authUser?.name || 'Admin'
                ).slice(0, 120),
                submittedByRole: String(
                  prev?.submittedByRole || req.authUser?.role || 'Admin'
                ).slice(0, 40),
                approvedBy: prevIsRefund && prev?.approvedBy ? String(prev.approvedBy).slice(0, 120) : undefined,
                approvedAt: prevIsRefund && prev?.approvedAt ? String(prev.approvedAt).slice(0, 40) : undefined,
                ...refundMeta,
                createdAt,
              };
            }

            // Cancellation refund (CR) expenses cannot be soft-deleted and can only be marked 'paid' via disburse-refund
            if (!prevIsRefund && validStatus === 'deleted' && prev) {
              const wasPaid = prev.status === 'paid';
              return {
                ...prev,
                status: 'deleted',
                deletedBy: String(req.authUser?.name || 'Owner').slice(0, 120),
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
              };
            }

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
            const isNowPaid = resolvedStatus === 'paid';
            const linkedCashTxId =
              !prevIsRefund && isNowPaid ? buildLinkedExpenseTxId(id) : undefined;
            return {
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
                  ? sanitizeSafeDisplayUrl(prev?.receiptUrl, { allowPdfDataUrl: true }) || receiptUrl
                  : receiptUrl,
              submittedBy: String(
                prev?.submittedBy || e.submittedBy || req.authUser?.name || 'Owner'
              ).slice(0, 120),
              submittedByRole: String(
                prev?.submittedByRole || e.submittedByRole || req.authUser?.role || 'Owner'
              ).slice(0, 40),
              approvedBy: isNowApproved
                ? String(
                    (wasApproved ? prev?.approvedBy : undefined) ||
                      req.authUser?.name ||
                      'Owner'
                  ).slice(0, 120)
                : resolvedStatus === 'rejected'
                  ? String(req.authUser?.name || 'Owner').slice(0, 120)
                  : undefined,
              approvedAt: isNowApproved
                ? String(
                    (wasApproved ? prev?.approvedAt : undefined) || new Date().toISOString()
                  ).slice(0, 40)
                : resolvedStatus === 'rejected'
                  ? new Date().toISOString()
                  : undefined,
              ...(!prevIsRefund && isNowPaid
                ? {
                    paidBy: String(
                      (prev?.status === 'paid' ? prev?.paidBy : undefined) ||
                        e.paidBy ||
                        req.authUser?.name ||
                        'Owner'
                    ).slice(0, 120),
                    paidAt: String(
                      (prev?.status === 'paid' ? prev?.paidAt : undefined) ||
                        e.paidAt ||
                        new Date().toISOString()
                    ).slice(0, 40),
                    cashTransactionId: linkedCashTxId,
                  }
                : {}),
              ...refundMeta,
              createdAt,
            };
          };

          const incomingExpenses = body.expenses.slice(0, 1000);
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
            // Admin cannot edit or delete already approved/paid expenses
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

          for (const rawItem of incomingExpenses) {
            if (!rawItem || typeof rawItem !== 'object') continue;
            const rawId = String((rawItem as Record<string, unknown>).id || '').trim().slice(0, 80);
            if (!rawId || seenIds.has(rawId)) continue;
            const prev = existingById.get(rawId);
            const sanitized = sanitizeExpenseItem(rawItem, prev);
            if (sanitized) {
              nextExpenses.push(sanitized);
              seenIds.add(rawId);
            }
          }

          patch.expenses = nextExpenses;

          const { counts } = await pushStoreToSupabase(creds.url, creds.serviceKey, patch, tid);
          let syncedExpenseTxs: Array<Record<string, unknown>> = [];
          let deletedExpenseTxIds: string[] = [];
          if (isApprover) {
            const syncResult = await syncPaidExpensesToLedger(
              creds.url,
              creds.serviceKey,
              tid,
              nextExpenses,
              existingExpenses
            );
            syncedExpenseTxs = syncResult.syncedExpenseTxs;
            deletedExpenseTxIds = syncResult.deletedExpenseTxIds;
          }
          res.json({
            ok: true,
            updatedAt: new Date().toISOString(),
            counts,
            syncedExpenseTxs,
            deletedExpenseTxIds,
          });
          return;
        }

        const { counts } = await pushStoreToSupabase(creds.url, creds.serviceKey, patch, tid);
        res.json({ ok: true, updatedAt: new Date().toISOString(), counts });
      } catch (err: unknown) {
        res.status(502).json({
          error:
            req.authUser?.role === 'Super Admin' && err instanceof Error
              ? err.message
              : 'Gagal menyimpan perubahan ke database.',
        });
      }
    }
  );

  app.post(
    '/api/store/reset-db',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({
          error: 'Database Supabase belum terhubung di server.',
        });
        return;
      }

      const tid = req.effectiveTenantId || 'default';
      try {
        const emptyDb: AtelierDbPayload = {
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
        };
        await pushStoreToSupabase(creds.url, creds.serviceKey, emptyDb, tid);
        res.json({ ok: true, message: 'Seluruh data untuk bisnis ini berhasil dikosongkan.' });
      } catch (err: unknown) {
        res.status(502).json({
          error:
            req.authUser?.role === 'Super Admin' && err instanceof Error
              ? err.message
              : 'Gagal mengosongkan database.',
        });
      }
    }
  );

  app.get(
    '/api/super-admin/tenants/:tenantId/reset-audit',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
        return;
      }
      const targetTenantId = String(req.params.tenantId || 'default').trim() || 'default';
      try {
        const result = await getTenantResetAuditAndSummary(
          creds.url,
          creds.serviceKey,
          targetTenantId
        );
        res.json({ ok: true, ...result });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memuat riwayat reset transaksi.',
        });
      }
    }
  );

  app.post(
    '/api/super-admin/tenants/:tenantId/reset-transactions',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database Supabase belum terhubung di server.' });
        return;
      }
      const targetTenantId = String(req.params.tenantId || 'default').trim() || 'default';
      const body = (req.body || {}) as Record<string, unknown>;
      const mode = body.mode === 'selected' ? 'selected' : 'bulk';
      const reason = String(body.reason || '').trim();
      if (!reason) {
        res.status(400).json({ error: 'Alasan reset wajib diisi untuk jejak audit.' });
        return;
      }
      try {
        const tenants = await listTenantsFromDb().catch(() => []);
        const matchedTenant = tenants.find((t) => t.id === targetTenantId);
        const result = await executeSuperAdminTransactionReset(
          creds.url,
          creds.serviceKey,
          targetTenantId,
          {
            mode,
            reason,
            performedBy: req.authUser?.name || req.authUser?.email || 'Super Admin',
            tenantName: matchedTenant?.name || targetTenantId,
            resetBookings: Boolean(body.resetBookings),
            resetPayments: Boolean(body.resetPayments),
            resetExpenses: Boolean(body.resetExpenses),
            resetOpeningBalances: Boolean(body.resetOpeningBalances),
            resetPromoUsage: Boolean(body.resetPromoUsage),
            resetReviews: Boolean(body.resetReviews),
            resetSchedule: Boolean(body.resetSchedule),
            bookingIds: Array.isArray(body.bookingIds)
              ? body.bookingIds.map((v) => String(v))
              : undefined,
            paymentTransactionIds: Array.isArray(body.paymentTransactionIds)
              ? body.paymentTransactionIds.map((v) => String(v))
              : undefined,
            expenseIds: Array.isArray(body.expenseIds)
              ? body.expenseIds.map((v) => String(v))
              : undefined,
          }
        );
        res.json(result);
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal menjalankan reset transaksi.',
        });
      }
    }
  );

  app.post('/api/public/bookings', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error:
          'Terlalu banyak permintaan pemesanan dalam waktu singkat. Silakan coba beberapa menit lagi.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({
        error:
          'Database pemesanan belum terhubung di server. Silakan hubungi admin bisnis.',
      });
      return;
    }

    const booking = req.body?.booking as Record<string, unknown> | undefined;
    if (
      !booking ||
      typeof booking !== 'object' ||
      !String(booking.clientName || '').trim() ||
      !String(booking.clientPhone || '').trim() ||
      !String(booking.eventDate || '').trim() ||
      !String(booking.serviceName || '').trim()
    ) {
      res.status(400).json({ error: 'Data pemesanan tidak lengkap.' });
      return;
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

    const serverBookingId = `booking-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const sanitizedBooking: Record<string, unknown> = {
      id: serverBookingId,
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
      eventLocationMapsUrl: sanitizeSafeDisplayUrl(booking.eventLocationMapsUrl),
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
      decorMoodboardUrl: sanitizeSafeDisplayUrl(booking.decorMoodboardUrl),
      readyTime: booking.readyTime ? String(booking.readyTime).trim().slice(0, 40) : undefined,
      hairOrHijabStyle: booking.hairOrHijabStyle
        ? String(booking.hairOrHijabStyle).trim().slice(0, 160)
        : undefined,
      skinNotes: booking.skinNotes ? String(booking.skinNotes).trim().slice(0, 500) : undefined,
      lookReferenceUrl: sanitizeSafeDisplayUrl(booking.lookReferenceUrl),
      paymentReceiptUrl: sanitizeSafeDisplayUrl(booking.paymentReceiptUrl, {
        allowPdfDataUrl: false,
      }),
      paymentReceiptDate: sanitizeSafeDisplayUrl(booking.paymentReceiptUrl, {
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

    const domainTenant = await resolveDomainTenant(req);
    if (domainTenant.status === 'suspended') {
      res.status(403).json({ error: 'Pemesanan pada layanan ini sedang dinonaktifkan sementara.' });
      return;
    }
    const tid = domainTenant.id;

    try {
      const targetEventDate = String(sanitizedBooking.eventDate || '').trim();
      const [integrations, configRows, packageRows, scheduleRows, dateBookingRows, resolvedFonnte] =
        await Promise.all([
          readIntegrationConfig(tid),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_atelier_config',
            `id=eq.${encodeURIComponent(tid)}&select=*`
          ).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_packages',
            `tenant_id=eq.${encodeURIComponent(tid)}&select=id,price`
          ).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_schedule_blocks',
            `tenant_id=eq.${encodeURIComponent(tid)}&date=eq.${encodeURIComponent(targetEventDate)}&select=date,reason,is_full_day_blocked`
          ).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_bookings',
            `tenant_id=eq.${encodeURIComponent(tid)}&event_date=eq.${encodeURIComponent(targetEventDate)}&select=id,status`
          ).catch(() => []),
          resolveEffectiveFonnteToken(tid),
        ]);

      const blockedDateRow = scheduleRows.find(
        (s) => String(s.date || '') === targetEventDate && s.is_full_day_blocked !== false
      );
      if (blockedDateRow) {
        const blockReason = blockedDateRow.reason
          ? ` (${String(blockedDateRow.reason).trim()})`
          : '';
        res.status(409).json({
          error: `Tanggal ${targetEventDate} tidak tersedia karena ditutup oleh studio${blockReason}. Silakan pilih tanggal lain.`,
        });
        return;
      }

      const activeDateSlots = dateBookingRows.filter(
        (b) => String(b.status || '').toLowerCase() !== 'cancelled'
      );
      if (activeDateSlots.length >= 2) {
        res.status(409).json({
          error: `Kuota jadwal pada tanggal ${targetEventDate} sudah penuh (maks. 2 sesi). Silakan pilih tanggal lain.`,
        });
        return;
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
          ? (configRow.profile as { timezone?: string; province?: string; city?: string })
          : null;
      const todayIso = getTodayDateStringInTz(tenantProfileForTz);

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

      await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
        mapBookingToRow(sanitizedBooking, tid),
      ]);

      if (validatedPromoId && Array.isArray(catalogMeta.promotions)) {
        const nextPromotions = (catalogMeta.promotions as Array<Record<string, unknown>>).map(
          (p) =>
            p.id === validatedPromoId
              ? { ...p, usageCount: (Number(p.usageCount) || 0) + 1 }
              : p
        );
        await pushStoreToSupabase(
          creds.url,
          creds.serviceKey,
          { promotions: nextPromotions },
          tid
        ).catch(() => {});
      }

      const hasFonnteSecret = Boolean(resolvedFonnte.token);
      const orderCreatedTpl =
        integrations.messageTemplates?.order_created || DEFAULT_MESSAGE_TEMPLATES.order_created;
      const shouldSendOrderCreated =
        Boolean(integrations.autoSendConfirmation) && Boolean(orderCreatedTpl.enabled);

      if (shouldSendOrderCreated && hasFonnteSecret) {
        const profile =
          configRow.profile && typeof configRow.profile === 'object'
            ? (configRow.profile as Record<string, unknown>)
            : {};
        const waMsg = renderMessageTemplate(
          orderCreatedTpl.content,
          sanitizedBooking as never,
          profile as never,
          { appUrl: process.env.APP_URL?.trim() || '' }
        );

        sendFonnteServerMessage(String(sanitizedBooking.clientPhone), waMsg, tid)
          .then(async (result) => {
            if (!result.status) return;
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
            await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
              mapBookingToRow(updatedBooking, tid),
            ]).catch(() => {});
          })
          .catch(() => {});
      }

      res.status(201).json({
        ok: true,
        autoConfirmationEnabled: Boolean(integrations.autoSendConfirmation && hasFonnteSecret),
      });
    } catch {
      res.status(502).json({
        error: 'Gagal menyimpan pesanan ke server. Silakan coba lagi.',
      });
    }
  });

  app.post('/api/public/orders/lookup', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan pencarian pesanan. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({ error: 'Database pesanan belum terhubung di server.' });
      return;
    }

    const orderCode = String(req.body?.orderCode || '').trim().toUpperCase();
    const normPhone = normalizeServerPhone(String(req.body?.phone || ''));
    if (!orderCode || !normPhone) {
      res.status(400).json({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' });
      return;
    }

    try {
      const domainTenant = await resolveDomainTenant(req);
      if (domainTenant.status === 'suspended') {
        res.status(403).json({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' });
        return;
      }
      const tenantFilter = `tenant_id=eq.${encodeURIComponent(domainTenant.id)}&select=*`;
      const [bookingRows, cashRows, txRows] = await Promise.all([
        selectSupabaseTable(creds.url, creds.serviceKey, 'mua_bookings', tenantFilter),
        selectSupabaseTable(creds.url, creds.serviceKey, 'mua_cash_accounts', tenantFilter),
        selectSupabaseTable(creds.url, creds.serviceKey, 'mua_payment_transactions', tenantFilter),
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
        res.status(404).json({
          error: 'Pesanan tidak ditemukan. Pastikan kode order dan nomor WhatsApp sesuai.',
        });
        return;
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

      res.json({ ok: true, booking: matched, bankAccounts, paymentHistory });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal membaca pesanan dari database.',
      });
    }
  });

  app.post('/api/public/orders/upload-receipt', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan unggah bukti transfer. Silakan coba lagi nanti.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({ error: 'Database pesanan belum terhubung di server.' });
      return;
    }

    const orderCode = String(req.body?.orderCode || '').trim().toUpperCase();
    const normPhone = normalizeServerPhone(String(req.body?.phone || ''));
    if (!orderCode || !normPhone) {
      res.status(400).json({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' });
      return;
    }

    const contentType = String(req.body?.contentType || '').split(';')[0].trim().toLowerCase();
    const ext = getAllowedPublicMimeExtension(contentType);
    if (!ext) {
      res.status(400).json({
        error: 'Format gambar tidak didukung atau gagal diproses.',
      });
      return;
    }

    const rawBase64 = String(req.body?.base64Data || '');
    const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
    if (!cleanBase64) {
      res.status(400).json({ error: 'File gambar bukti transfer kosong.' });
      return;
    }

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({
        error: 'Ukuran file bukti transfer melebihi batas maksimum 2 MB.',
      });
      return;
    }
    if (!isValidImageBinary(buffer, contentType)) {
      res.status(400).json({
        error: 'File yang dikirim bukan gambar yang valid.',
      });
      return;
    }

    try {
      const domainTenant = await resolveDomainTenant(req);
      if (domainTenant.status === 'suspended') {
        res.status(403).json({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' });
        return;
      }
      const tid = domainTenant.id;
      const bookingRows = await selectSupabaseTable(
        creds.url,
        creds.serviceKey,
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
        res.status(404).json({ error: 'Pesanan tidak ditemukan atau nomor WhatsApp tidak cocok.' });
        return;
      }

      const folder = 'receipts';
      const fileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const objectKey = tid === 'default' ? `${folder}/${fileName}` : `tenants/${tid}/${folder}/${fileName}`;

      const cfg = await readIntegrationConfig(tid);
      const accountId = validateR2AccountId(cfg.r2AccountId);
      const bucketName = validateR2BucketName(cfg.r2BucketName);
      const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
      const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

      if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
        res.status(503).json({
          error:
            'Layanan penyimpanan media belum tersedia saat ini.',
        });
        return;
      }

      const uploadRes = await executeR2Request({
        method: 'PUT',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
        contentType,
        bodyBuffer: buffer,
      });
      if (!uploadRes.ok) {
        res.status(502).json({
          error: 'Gagal mengunggah bukti transfer. Silakan coba lagi.',
        });
        return;
      }
      const uploadedUrl = buildPublicMediaUrl(cfg.r2PublicDomain, objectKey);

      const paymentSenderName = req.body?.paymentSenderName
        ? String(req.body.paymentSenderName).trim().slice(0, 120)
        : matched.paymentSenderName;
      const selectedBankName = req.body?.selectedBankName
        ? String(req.body.selectedBankName).trim().slice(0, 120)
        : matched.selectedBankName;

      const nowIso = new Date().toISOString();
      const updatedRecord: Record<string, unknown> = {
        ...matched,
        paymentReceiptUrl: uploadedUrl,
        paymentReceiptDate: nowIso,
        paymentSenderName,
        selectedBankName,
      };

      await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
        mapBookingToRow(updatedRecord, tid),
      ]);

      res.status(201).json({
        ok: true,
        url: uploadedUrl,
        format: ext === 'jpg' ? 'jpeg' : ext,
        contentType,
        booking: updatedRecord,
        storage: 'cloudflare_r2',
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan bukti transfer. Silakan coba lagi.',
      });
    }
  });

  app.post('/api/public/orders/submit-payment-proof', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak pengiriman bukti pembayaran. Silakan coba beberapa saat lagi.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({ error: 'Database pesanan belum terhubung di server.' });
      return;
    }

    const orderCode = String(req.body?.orderCode || '').trim().toUpperCase();
    const normPhone = normalizeServerPhone(String(req.body?.phone || ''));
    const safeReceiptUrl = sanitizeSafeDisplayUrl(req.body?.receiptUrl);

    if (!orderCode || !normPhone) {
      res.status(400).json({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' });
      return;
    }
    if (!safeReceiptUrl) {
      res.status(400).json({ error: 'Bukti pembayaran wajib diunggah terlebih dahulu.' });
      return;
    }

    try {
      const domainTenant = await resolveDomainTenant(req);
      if (domainTenant.status === 'suspended') {
        res.status(403).json({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' });
        return;
      }
      const tid = domainTenant.id;
      const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;

      const [bookingRows, cashRows, txRows, configRows, packageRows] = await Promise.all([
        selectSupabaseTable(creds.url, creds.serviceKey, 'mua_bookings', tenantFilter),
        selectSupabaseTable(creds.url, creds.serviceKey, 'mua_cash_accounts', tenantFilter),
        selectSupabaseTable(creds.url, creds.serviceKey, 'mua_payment_transactions', tenantFilter),
        selectSupabaseTable(
          creds.url,
          creds.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(tid)}&select=profile`
        ).catch(() => []),
        selectSupabaseTable(
          creds.url,
          creds.serviceKey,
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
        res.status(404).json({ error: 'Pesanan tidak ditemukan atau nomor WhatsApp tidak cocok.' });
        return;
      }
      if (String(matched.status || '') === 'cancelled') {
        res.status(400).json({
          error: 'Pesanan ini sudah dibatalkan sehingga tidak dapat menerima bukti pembayaran.',
        });
        return;
      }

      const accounts = cashRows.map(mapRowToCashAccount);
      const requestedAccId = String(req.body?.accountId || '').trim();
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
        res.status(400).json({
          error: 'Pesanan ini sudah lunas dan tidak memerlukan pembayaran tambahan.',
        });
        return;
      }
      const rawAmount = Math.round(Number(req.body?.amount) || 0);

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
          res.status(400).json({
            error: `Nominal pembayaran pertama minimal DP ${dpPolicyLabel}.`,
          });
          return;
        }
        if (rawAmount <= 0) {
          res.status(400).json({
            error: `Mohon isi nominal pembayaran pertama minimal DP ${dpPolicyLabel}.`,
          });
          return;
        }
      }

      if (remaining > 0 && rawAmount > remaining) {
        res.status(400).json({
          error: `Nominal melebihi sisa tagihan (Rp ${remaining.toLocaleString('id-ID')}).`,
        });
        return;
      }

      const amount = Math.max(
        1,
        Math.min(
          Math.max(remaining, totalPrice, 500000000),
          rawAmount > 0 ? rawAmount : remaining || totalPrice
        )
      );

      const methodRaw = String(req.body?.method || 'Transfer Bank').trim();
      const method: 'Transfer Bank' | 'Tunai' | 'QRIS' =
        methodRaw === 'QRIS' ? 'QRIS' : methodRaw === 'Tunai' ? 'Tunai' : 'Transfer Bank';

      const categoryRaw = String(req.body?.category || '').trim();
      const category: 'dp' | 'pelunasan' =
        categoryRaw === 'pelunasan' || (remaining > 0 && amount >= remaining)
          ? 'pelunasan'
          : 'dp';

      const senderName = String(req.body?.senderName || '').trim().slice(0, 120) || undefined;
      const extraNotes = String(req.body?.notes || '').trim().slice(0, 260);
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];
      const ym = todayStr.slice(0, 7).replace('-', '');
      const tCode = normalizeTenantCode(domainTenant.tenantCode) || '01';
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

      const newTx: Record<string, unknown> = {
        id: `pay-client-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        receiptCode,
        date: todayStr,
        bookingId: matched.id,
        clientCode: matched.clientCode || undefined,
        clientName: matched.clientName || undefined,
        invoiceCode: docCode || undefined,
        accountId: matchedAccount?.id || 'acc-bank-default',
        accountName: matchedAccount?.name || String(req.body?.selectedBankName || 'Transfer Bank').slice(0, 120),
        direction: 'in',
        category,
        amount,
        method,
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
        upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_payment_transactions', [
          mapTxToRow(newTx, tid),
        ]),
        upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
          mapBookingToRow(updatedBooking, tid),
        ]),
      ]);

      // Best-effort WhatsApp notification to Owner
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
            `Metode: ${method} (${String(newTx.accountName)})`,
            `Status: *Pending Verifikasi*`,
            '',
            'Mohon buka Dashboard > Pembayaran & Kas > Terima Pembayaran untuk memverifikasi bukti transfer ini.',
          ]
            .filter((line) => line !== null)
            .join('\n');
          const fonnteRes = await sendFonnteServerMessage(ownerPhone, waMsg, tid);
          ownerNotified = Boolean(fonnteRes.status);
        }
      } catch {
        ownerNotified = false;
      }

      res.status(201).json({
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
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal mengirim bukti pembayaran ke server.',
      });
    }
  });

  app.post('/api/public/media/upload', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan unggah gambar. Silakan coba lagi beberapa saat.',
      });
      return;
    }

    const requestedFolder = sanitizeFolder(req.body?.folder);
    const folder = requestedFolder === 'receipts' ? 'receipts' : 'checkout';

    const contentType = String(req.body?.contentType || '').split(';')[0].trim().toLowerCase();
    const ext = getAllowedPublicMimeExtension(contentType);
    if (!ext) {
      res.status(400).json({
        error: 'Format gambar tidak didukung atau gagal diproses.',
      });
      return;
    }

    const rawBase64 = String(req.body?.base64Data || '');
    const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
    if (!cleanBase64) {
      res.status(400).json({ error: 'Konten gambar kosong.' });
      return;
    }

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({
        error: 'Ukuran file gambar tidak valid atau melebihi batas maksimum 2 MB.',
      });
      return;
    }
    if (!isValidImageBinary(buffer, contentType)) {
      res.status(400).json({
        error: 'File yang dikirim bukan gambar yang valid.',
      });
      return;
    }

    const domainTenant = await resolveDomainTenant(req);
    if (domainTenant.status === 'suspended') {
      res.status(403).json({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' });
      return;
    }
    const tid = domainTenant.id;
    const cfg = await readIntegrationConfig(tid);
    const accountId = validateR2AccountId(cfg.r2AccountId);
    const bucketName = validateR2BucketName(cfg.r2BucketName);
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

    if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
      res.status(503).json({
        error:
          'Layanan penyimpanan media belum tersedia saat ini.',
      });
      return;
    }

    const fileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const objectKey = tid === 'default' ? `${folder}/${fileName}` : `tenants/${tid}/${folder}/${fileName}`;

    try {
      const uploadRes = await executeR2Request({
        method: 'PUT',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
        contentType,
        bodyBuffer: buffer,
      });

      if (!uploadRes.ok) {
        res.status(502).json({
          error: 'Gagal mengunggah gambar. Silakan coba lagi.',
        });
        return;
      }

      const url = buildPublicMediaUrl(cfg.r2PublicDomain, objectKey);
      res.status(201).json({
        ok: true,
        url,
        key: objectKey,
        format: ext === 'jpg' ? 'jpeg' : ext,
        contentType,
        storage: 'cloudflare_r2',
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal mengunggah gambar. Silakan coba lagi.',
      });
    }
  });

  app.post('/api/public/reviews', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error:
          'Terlalu banyak pengiriman ulasan dalam waktu singkat. Silakan coba beberapa menit lagi.',
      });
      return;
    }

    const creds = getSupabaseCreds();
    if (!creds) {
      res.status(503).json({
        error: 'Database ulasan belum terhubung di server.',
      });
      return;
    }

    const review = req.body?.review as Record<string, unknown> | undefined;
    if (
      !review ||
      typeof review !== 'object' ||
      !String(review.clientName || '').trim() ||
      !String(review.comment || '').trim()
    ) {
      res.status(400).json({ error: 'Data ulasan tidak lengkap.' });
      return;
    }

    const rawBookingCode = review.verifiedBookingCode
      ? String(review.verifiedBookingCode).trim().toUpperCase().slice(0, 60)
      : '';

    try {
      const domainTenant = await resolveDomainTenant(req);
      if (domainTenant.status === 'suspended') {
        res.status(403).json({ error: 'Layanan bisnis ini sedang dinonaktifkan sementara.' });
        return;
      }

      let verifiedCode: string | undefined;
      if (rawBookingCode) {
        const bookingRows = await selectSupabaseTable(
          creds.url,
          creds.serviceKey,
          'mua_bookings',
          `tenant_id=eq.${encodeURIComponent(domainTenant.id)}&select=status,booking_code,so_code,in_code,bl_code`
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

      const serverReviewId = `review-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      const isPublished = Boolean(verifiedCode);
      const sanitizedReview: Record<string, unknown> = {
        id: serverReviewId,
        clientName: String(review.clientName).trim().slice(0, 100),
        eventType: String(review.eventType || 'Layanan Rias').trim().slice(0, 80),
        rating: Math.min(5, Math.max(1, Number(review.rating || 5))),
        comment: String(review.comment).trim().slice(0, 1000),
        eventDate: review.eventDate ? String(review.eventDate).trim().slice(0, 20) : '',
        clientPhoto: sanitizeSafeDisplayUrl(review.clientPhoto),
        ...(verifiedCode ? { verifiedBookingCode: verifiedCode } : {}),
        isPublished,
        createdAt: new Date().toISOString(),
      };

      await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_reviews', [
        mapReviewToRow(sanitizedReview, domainTenant.id),
      ]);
      res.status(201).json({
        ok: true,
        isPublished,
        requiresModeration: !isPublished,
        verified: Boolean(verifiedCode),
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menyimpan ulasan ke database.',
      });
    }
  });

  // --- INTEGRATIONS CONFIG STATUS & UPDATE ---
  app.get(
    '/api/integrations/status',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const tid = req.effectiveTenantId || 'default';
      const isSuperAdmin = req.authUser?.role === 'Super Admin';
      const cfg = await readIntegrationConfig(tid);
      res.json({
        env: isSuperAdmin ? await getEnvDiagnostics(tid) : undefined,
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
  );

  app.put(
    '/api/integrations/config',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const tid = req.effectiveTenantId || 'default';
      const isSuperAdmin = req.authUser?.role === 'Super Admin';

      const rawSupabaseUrl =
        isSuperAdmin && req.body?.supabaseUrl !== undefined
          ? String(req.body.supabaseUrl).trim()
          : undefined;
      if (rawSupabaseUrl) {
        const safeUrl = validateSafeHttpsUrl(rawSupabaseUrl);
        if (!safeUrl) {
          res.status(400).json({
            error: 'Supabase URL harus menggunakan HTTPS publik yang valid.',
          });
          return;
        }
      }

      const rawR2AccountId =
        isSuperAdmin && req.body?.r2AccountId !== undefined
          ? String(req.body.r2AccountId).trim()
          : undefined;
      if (rawR2AccountId && !validateR2AccountId(rawR2AccountId)) {
        res.status(400).json({
          error:
            'Cloudflare Account ID hanya boleh berisi huruf/angka/tanda hubung (8-64 karakter).',
        });
        return;
      }

      const rawR2Bucket =
        isSuperAdmin && req.body?.r2BucketName !== undefined
          ? String(req.body.r2BucketName).trim().toLowerCase()
          : undefined;
      if (rawR2Bucket && !validateR2BucketName(rawR2Bucket)) {
        res.status(400).json({
          error: 'Nama R2 Bucket harus huruf kecil, angka, atau tanda hubung (3-63 karakter).',
        });
        return;
      }

      const rawR2Domain =
        isSuperAdmin && req.body?.r2PublicDomain !== undefined
          ? String(req.body.r2PublicDomain).trim()
          : undefined;
      if (rawR2Domain && !validateSafeHttpsUrl(rawR2Domain)) {
        res.status(400).json({
          error:
            'R2 Public Domain harus berupa URL HTTPS publik yang valid (contoh: https://pub-xxx.r2.dev).',
        });
        return;
      }

      const rawFonnteToken =
        typeof req.body?.fonnteToken === 'string' ? req.body.fonnteToken.trim() : undefined;
      const clearFonnteToken = req.body?.clearFonnteToken === true;

      try {
        const updated = await writeIntegrationConfig(
          {
            supabaseUrl: rawSupabaseUrl,
            supabaseAnonKey:
              isSuperAdmin && req.body?.supabaseAnonKey !== undefined
                ? String(req.body.supabaseAnonKey).trim()
                : undefined,
            supabaseSyncEnabled:
              isSuperAdmin && req.body?.supabaseSyncEnabled !== undefined
                ? Boolean(req.body.supabaseSyncEnabled)
                : undefined,
            r2AccountId: rawR2AccountId,
            r2BucketName: rawR2Bucket,
            r2PublicDomain: rawR2Domain,
            autoSendConfirmation:
              req.body?.autoSendConfirmation !== undefined
                ? Boolean(req.body.autoSendConfirmation)
                : undefined,
            autoSendReminderH3:
              req.body?.autoSendReminderH3 !== undefined
                ? Boolean(req.body.autoSendReminderH3)
                : undefined,
            autoSendReminderH1:
              req.body?.autoSendReminderH1 !== undefined
                ? Boolean(req.body.autoSendReminderH1)
                : undefined,
            messageTemplates:
              req.body?.messageTemplates && typeof req.body.messageTemplates === 'object'
                ? (req.body.messageTemplates as Partial<MessageTemplatesMap>)
                : undefined,
            documentTemplatesOverride:
              req.body?.documentTemplatesOverride &&
              typeof req.body.documentTemplatesOverride === 'object'
                ? (req.body.documentTemplatesOverride as TenantDocumentTemplatesOverride)
                : undefined,
            changelogs:
              Array.isArray(req.body?.changelogs) && isSuperAdmin
                ? (req.body.changelogs as ChangelogEntry[])
                : undefined,
            fonnteToken:
              rawFonnteToken && rawFonnteToken.length > 0 ? rawFonnteToken : undefined,
            clearFonnteToken,
          },
          tid
        );

        res.json({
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
          env: isSuperAdmin ? await getEnvDiagnostics(tid) : undefined,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan konfigurasi integrasi ke database.',
        });
      }
    }
  );

  // --- FONNTE WHATSAPP SERVER PROXY ROUTES ---
  app.post(
    '/api/fonnte/test',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const tid = req.effectiveTenantId || 'default';
      const result = await testFonnteServerDevice(tid);
      res.status(result.status ? 200 : 400).json(result);
    }
  );

  app.post(
    '/api/fonnte/send',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const targetPhone = String(req.body?.targetPhone || '').trim();
      const message = String(req.body?.message || '').trim();
      if (!targetPhone || !message) {
        res.status(400).json({
          status: false,
          message: 'Nomor WhatsApp tujuan dan isi pesan wajib diisi.',
        });
        return;
      }

      const tid = req.effectiveTenantId || 'default';
      const result = await sendFonnteServerMessage(targetPhone, message, tid);
      res.status(result.status ? 200 : 400).json(result);
    }
  );

  // --- PAYMENT PROOF VERIFICATION ROUTE (ADMIN / OWNER / SUPER ADMIN) ---
  app.post(
    '/api/payments/:id/verify',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database belum terhubung di server.' });
        return;
      }

      const tid = req.effectiveTenantId || 'default';
      const txId = String(req.params.id || '').trim();
      const action = String(req.body?.action || '').trim().toLowerCase();
      if (!txId || (action !== 'verify' && action !== 'reject')) {
        res.status(400).json({ error: 'ID transaksi dan aksi (verify/reject) wajib valid.' });
        return;
      }
      const rejectionReason =
        action === 'reject'
          ? String(req.body?.rejectionReason || '').trim().slice(0, 300) ||
            'Bukti transfer tidak sesuai atau belum terbaca.'
          : undefined;

      try {
        const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
        const [txRows, bookingRows, cashRows, configRows, tenantRows] = await Promise.all([
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_payment_transactions', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_bookings', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_atelier_config',
            `id=eq.${encodeURIComponent(tid)}&select=profile`
          ).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_tenants',
            `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`
          ).catch(() => []),
        ]);

        const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
        const targetIdx = allTxs.findIndex((t) => String(t.id) === txId);
        if (targetIdx === -1) {
          res.status(404).json({ error: 'Transaksi pembayaran tidak ditemukan.' });
          return;
        }

        const existingTx = allTxs[targetIdx];
        const accounts = cashRows.map(mapRowToCashAccount);
        const nowIso = new Date().toISOString();
        const actorName = req.authUser?.name || req.authUser?.username || 'Admin';

        // Optional admin edits before approving
        let editedAmount = Number(existingTx.amount) || 0;
        if (action === 'verify' && req.body?.amount !== undefined && req.body?.amount !== null && req.body?.amount !== '') {
          const parsedAmount = Math.round(Number(req.body.amount));
          if (Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= 500000000) {
            editedAmount = parsedAmount;
          }
        }

        let editedAccountId = String(existingTx.accountId || '');
        let editedAccountName = String(existingTx.accountName || '');
        if (action === 'verify' && req.body?.accountId) {
          const reqAccId = String(req.body.accountId).trim();
          const matchedAcc = accounts.find((a) => a.id === reqAccId);
          if (matchedAcc) {
            editedAccountId = String(matchedAcc.id || '');
            editedAccountName = String(matchedAcc.name || '');
          }
        }

        let editedMethod = String(existingTx.method || 'Transfer Bank');
        if (action === 'verify' && req.body?.method) {
          const mRaw = String(req.body.method).trim();
          if (mRaw === 'Transfer Bank' || mRaw === 'QRIS' || mRaw === 'Tunai') {
            editedMethod = mRaw;
          }
        }

        let editedCategory = String(existingTx.category || 'dp');
        if (action === 'verify' && (req.body?.category === 'dp' || req.body?.category === 'pelunasan')) {
          editedCategory = req.body.category;
        }

        let editedDate = String(existingTx.date || nowIso.split('T')[0]);
        if (action === 'verify' && typeof req.body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date.trim())) {
          editedDate = req.body.date.trim();
        }

        const editedNotes =
          action === 'verify' && typeof req.body?.notes === 'string'
            ? req.body.notes.trim().slice(0, 300)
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

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_payment_transactions', [
          mapTxToRow(updatedTx, tid),
        ]);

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

          // Auto-issue IN & BL & upgrade pending -> confirmed when first payment is approved (SO -> IN -> BL)
          if (action === 'verify' && verifiedIncomingTotal > 0) {
            const tCode = normalizeTenantCode(String(tenantRows[0]?.tenant_code || '01')) || '01';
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

          await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
            mapBookingToRow(updatedBooking, tid),
          ]);
        }

        // Best-effort WhatsApp notifications (Client & Owner)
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
              const cRes = await sendFonnteServerMessage(clientPhone, clientMsg, tid);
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
              const oRes = await sendFonnteServerMessage(ownerPhone, ownerMsg, tid);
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
            const cRes = await sendFonnteServerMessage(clientPhone, rejectMsg, tid);
            clientNotified = Boolean(cRes.status);
          }
        } catch {
          // Best-effort notification failure must never roll back DB state
        }

        res.json({
          ok: true,
          transaction: updatedTx,
          booking: updatedBooking,
          blNewlyIssued,
          clientNotified,
          ownerNotified,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memverifikasi transaksi pembayaran.',
        });
      }
    }
  );

  // --- BOOKING CANCELLATION & REFUND (ADMIN REQUESTS APPROVAL; OWNER/SUPER ADMIN EXECUTES) ---
  const isSafeServerReceiptUrl = (raw?: unknown): boolean => {
    const s = String(raw || '').trim();
    if (!s) return false;
    if (
      /^\/api\/media\/r2\/(?:tenants\/[a-z0-9_-]+\/)?[a-z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(s) &&
      !s.includes('..')
    ) {
      return true;
    }
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
      return true;
    }
    try {
      const parsed = new URL(s);
      return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  };

  const computeRefundValues = (
    policyRaw: unknown,
    percentRaw: unknown,
    amountRaw: unknown,
    paidTotal: number
  ) => {
    const safePaid = Math.max(0, Math.round(paidTotal));
    const policy =
      policyRaw === 'percent' || policyRaw === 'custom' || policyRaw === 'full'
        ? (policyRaw as 'percent' | 'custom' | 'full')
        : 'forfeit';
    if (safePaid <= 0 || policy === 'forfeit') {
      return { refundPolicy: 'forfeit' as const, refundPercent: 0, refundAmount: 0 };
    }
    if (policy === 'full') {
      return { refundPolicy: 'full' as const, refundPercent: 100, refundAmount: safePaid };
    }
    if (policy === 'percent') {
      const pct = Math.max(0, Math.min(100, Math.round(Number(percentRaw) || 0)));
      const amt = Math.min(safePaid, Math.round((safePaid * pct) / 100));
      return { refundPolicy: 'percent' as const, refundPercent: pct, refundAmount: amt };
    }
    const customAmt = Math.max(0, Math.min(safePaid, Math.round(Number(amountRaw) || 0)));
    const pct = safePaid > 0 ? Math.round((customAmt / safePaid) * 100) : 0;
    return { refundPolicy: 'custom' as const, refundPercent: pct, refundAmount: customAmt };
  };

  const generateServerRefundCode = (
    allTxs: Array<Record<string, unknown>>,
    dateStr: string,
    tenantCode: string
  ): string => {
    const tCode = normalizeTenantCode(tenantCode);
    const parts = dateStr.split('-');
    const ym = parts.length >= 2 ? `${parts[0]}${parts[1]}` : new Date().toISOString().slice(0, 7).replace('-', '');
    const regex =
      tCode === '01'
        ? new RegExp(`^RF(?:${tCode})?${ym}(\\d{4,})$`)
        : new RegExp(`^RF${tCode}${ym}(\\d{4,})$`);
    let maxSeq = 0;
    for (const tx of allTxs) {
      const match = String(tx.receiptCode || '').trim().match(regex);
      if (match) {
        const seq = parseInt(match[1], 10);
        if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
    return `RF${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
  };

  const generateServerCrExpenseCode = (
    allExpenses: Array<Record<string, unknown>>,
    dateStr: string,
    tenantCode: string
  ): string => {
    const tCode = normalizeTenantCode(tenantCode);
    const parts = dateStr.split('-');
    const ym = parts.length >= 2 ? `${parts[0]}${parts[1]}` : new Date().toISOString().slice(0, 7).replace('-', '');
    const regex =
      tCode === '01'
        ? new RegExp(`^CR(?:${tCode})?${ym}(\\d{4,})$`)
        : new RegExp(`^CR${tCode}${ym}(\\d{4,})$`);
    let maxSeq = 0;
    for (const exp of allExpenses) {
      const match = String(exp.expenseCode || '').trim().match(regex);
      if (match) {
        const seq = parseInt(match[1], 10);
        if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
    return `CR${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
  };

  const readTenantExpensesFromConfigRow = (configRow?: Record<string, unknown>) => {
    const existingCfg =
      configRow?.integration_config && typeof configRow.integration_config === 'object'
        ? ({ ...(configRow.integration_config as Record<string, unknown>) })
        : {};
    const existingMeta =
      existingCfg.catalogMeta && typeof existingCfg.catalogMeta === 'object'
        ? ({ ...(existingCfg.catalogMeta as Record<string, unknown>) })
        : {};
    const expenses = Array.isArray(existingMeta.expenses)
      ? (existingMeta.expenses as Array<Record<string, unknown>>).filter(
          (item) => item && typeof item === 'object'
        )
      : [];
    return { existingCfg, existingMeta, expenses };
  };

  app.post(
    '/api/bookings/:id/cancel',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database belum terkonfigurasi di server.' });
        return;
      }

      const bookingId = String(req.params.id || '').trim();
      const tid = req.effectiveTenantId || 'default';
      const body = (req.body || {}) as Record<string, unknown>;
      const reason = String(body.reason || '').trim();
      if (!bookingId || reason.length < 3) {
        res.status(400).json({ error: 'Alasan pembatalan wajib diisi minimal 3 karakter.' });
        return;
      }

      try {
        const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
        const [bookingRows, txRows, cashRows, configRows, tenantRows] = await Promise.all([
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_bookings', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_payment_transactions', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_atelier_config',
            `id=eq.${encodeURIComponent(tid)}&select=profile`
          ).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_tenants',
            `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`
          ).catch(() => []),
        ]);

        const allBookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
        const target = allBookings.find((b) => String(b.id || '') === bookingId);
        if (!target) {
          res.status(404).json({ error: 'Data pesanan / Booking List tidak ditemukan.' });
          return;
        }
        if (String(target.status || '') === 'cancelled') {
          res.status(409).json({ error: 'Acara ini sudah berstatus dibatalkan.' });
          return;
        }
        if (String(target.status || '') === 'completed') {
          res.status(409).json({ error: 'Acara yang sudah selesai tidak dapat dibatalkan.' });
          return;
        }
        const existingCancelReq =
          target.cancellationRequest && typeof target.cancellationRequest === 'object'
            ? (target.cancellationRequest as Record<string, unknown>)
            : null;
        if (existingCancelReq && String(existingCancelReq.status || '') === 'pending') {
          res.status(409).json({
            error: 'Pengajuan pembatalan untuk booking ini sudah ada dan sedang menunggu approval.',
          });
          return;
        }

        const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
        const accounts = cashRows.map(mapRowToCashAccount) as Array<Record<string, unknown>>;

        const verifiedPaidFromTxs = allTxs
          .filter(
            (t) =>
              String(t.bookingId || '') === bookingId &&
              String(t.direction || '') === 'in' &&
              (!t.verificationStatus || String(t.verificationStatus) === 'verified')
          )
          .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
        const paidTotal = Math.max(verifiedPaidFromTxs, Number(target.dpPaid) || 0);

        const { refundPolicy, refundPercent, refundAmount } = computeRefundValues(
          body.refundPolicy,
          body.refundPercent,
          body.refundAmount,
          paidTotal
        );

        let refundAccountId = '';
        let refundAccountName = '';
        if (refundAmount > 0) {
          const reqAccId = String(body.refundAccountId || '').trim();
          if (!reqAccId) {
            res.status(400).json({ error: 'Akun Kas / Bank sumber refund wajib dipilih.' });
            return;
          }
          const matchedAcc = accounts.find((a) => String(a.id || '') === reqAccId);
          if (!matchedAcc) {
            res.status(400).json({ error: 'Akun Kas / Bank sumber refund tidak valid atau tidak ditemukan.' });
            return;
          }
          refundAccountId = String(matchedAcc.id || '');
          refundAccountName = String(matchedAcc.name || '');
        }

        const mRaw = String(body.refundMethod || 'Transfer Bank').trim();
        const refundMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' =
          mRaw === 'Tunai' ? 'Tunai' : mRaw === 'QRIS' ? 'QRIS' : 'Transfer Bank';
        const refundDateRaw = String(body.refundDate || '').trim();
        const refundDate = /^\d{4}-\d{2}-\d{2}$/.test(refundDateRaw)
          ? refundDateRaw
          : new Date().toISOString().slice(0, 10);
        const sendWhatsApp = body.sendWhatsApp !== false;
        const actorName = req.authUser!.name || req.authUser!.username || req.authUser!.email;
        const actorRole = req.authUser!.role;
        const nowIso = new Date().toISOString();

        // All roles (Admin, Owner, Super Admin) submit an approval request first.
        // Refund transfer proof & bank reference can only be uploaded on the CR expense AFTER approval.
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

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
          mapBookingToRow(updatedBooking, tid),
        ]);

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
          if (ownerPhone) {
            const blCode = String(target.blCode || target.soCode || target.bookingCode || '-');
            const ownerMsg = [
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
            const oRes = await sendFonnteServerMessage(ownerPhone, ownerMsg, tid);
            ownerNotified = Boolean(oRes.status);
          }
        } catch {
          // best effort
        }

        res.json({
          ok: true,
          mode: 'requested',
          booking: updatedBooking,
          ownerNotified,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal mengajukan pembatalan acara.',
        });
      }
    }
  );

  app.post(
    '/api/bookings/:id/cancel-approval',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database belum terkonfigurasi di server.' });
        return;
      }

      const bookingId = String(req.params.id || '').trim();
      const tid = req.effectiveTenantId || 'default';
      const body = (req.body || {}) as Record<string, unknown>;
      const action = body.action === 'reject' ? 'reject' : 'approve';
      const reviewNotes = String(body.reviewNotes || '').trim();

      try {
        const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
        const [bookingRows, txRows, cashRows, configRows, tenantRows, userRows] = await Promise.all([
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_bookings', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_payment_transactions', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_atelier_config',
            `id=eq.${encodeURIComponent(tid)}&select=profile,homepage_config,integration_config`
          ),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_tenants',
            `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`
          ).catch(() => []),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_users',
            `tenant_id=eq.${encodeURIComponent(tid)}&select=name,username,email,whatsapp,role`
          ).catch(() => []),
        ]);

        const allBookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
        const target = allBookings.find((b) => String(b.id || '') === bookingId);
        if (!target) {
          res.status(404).json({ error: 'Data pesanan tidak ditemukan.' });
          return;
        }

        const pendingReq =
          target.cancellationRequest && typeof target.cancellationRequest === 'object'
            ? (target.cancellationRequest as Record<string, unknown>)
            : null;
        if (!pendingReq || String(pendingReq.status || '') !== 'pending') {
          res.status(409).json({ error: 'Tidak ada pengajuan pembatalan berstatus pending.' });
          return;
        }

        const actorName = req.authUser!.name || req.authUser!.username || req.authUser!.email;
        const nowIso = new Date().toISOString();
        const profileVal =
          configRows[0]?.profile && typeof configRows[0].profile === 'object'
            ? (configRows[0].profile as Record<string, unknown>)
            : {};
        const atelierName = String(profileVal.atelierName || tenantRows[0]?.name || 'Bisnis');
        const ownerPhone = normalizeServerPhone(
          String(profileVal.ownerNotificationPhone || profileVal.whatsappNumber || '')
        );
        const soCode = String(target.soCode || target.bookingCode || '-');
        const inCode = String(target.inCode || '-');
        const blCode = String(target.blCode || '-');
        const docRef = String(
          target.blCode || target.soCode || target.inCode || target.bookingCode || '-'
        );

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
          await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
            mapBookingToRow(updatedBooking, tid),
          ]);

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
              `*Pengajuan Pembatalan Ditolak* — ${atelierName}`,
              '',
              `Ditinjau oleh: *${actorName}*`,
              `Client: ${String(target.clientName || '-')}`,
              `Kode Booking: *${docRef}*`,
              `Catatan: ${finalNotes}`,
              '',
              'Jadwal acara tetap aktif.',
            ].join('\n');
            if (reqPhone) {
              const rRes = await sendFonnteServerMessage(reqPhone, rejectMsg, tid);
              requesterNotified = Boolean(rRes.status);
            } else if (ownerPhone && pendingReq.requestedByRole === 'Admin') {
              const oRes = await sendFonnteServerMessage(ownerPhone, rejectMsg, tid);
              requesterNotified = Boolean(oRes.status);
            }
          } catch {
            // best effort
          }

          res.json({ ok: true, action: 'reject', booking: updatedBooking, requesterNotified });
          return;
        }

        // Approve flow: cancel booking, reject pending incoming txs, and if refundAmount > 0
        // automatically create an Expense item with prefix CR... (cash is NOT deducted until CR is edited & paid with receipt + bank reference).
        const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
        const accounts = cashRows.map(mapRowToCashAccount) as Array<Record<string, unknown>>;
        const verifiedPaidFromTxs = allTxs
          .filter(
            (t) =>
              String(t.bookingId || '') === bookingId &&
              String(t.direction || '') === 'in' &&
              (!t.verificationStatus || String(t.verificationStatus) === 'verified')
          )
          .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
        const paidTotal = Math.max(verifiedPaidFromTxs, Number(target.dpPaid) || 0);

        const { refundPolicy, refundPercent, refundAmount } = computeRefundValues(
          body.refundPolicy !== undefined ? body.refundPolicy : pendingReq.refundPolicy,
          body.refundPercent !== undefined ? body.refundPercent : pendingReq.refundPercent,
          body.refundAmount !== undefined ? body.refundAmount : pendingReq.refundAmount,
          paidTotal
        );

        let refundAccountId = '';
        let refundAccountName = '';
        if (refundAmount > 0) {
          const reqAccId = String(body.refundAccountId || pendingReq.refundAccountId || '').trim();
          if (!reqAccId) {
            res.status(400).json({ error: 'Akun Kas / Bank sumber refund wajib dipilih sebelum menyetujui.' });
            return;
          }
          const matchedAcc = accounts.find((a) => String(a.id || '') === reqAccId);
          if (!matchedAcc) {
            res.status(400).json({ error: 'Akun Kas / Bank sumber refund tidak valid atau tidak ditemukan.' });
            return;
          }
          refundAccountId = String(matchedAcc.id || '');
          refundAccountName = String(matchedAcc.name || '');
        }

        const mRaw = String(body.refundMethod || pendingReq.refundMethod || 'Transfer Bank').trim();
        const refundMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' =
          mRaw === 'Tunai' ? 'Tunai' : mRaw === 'QRIS' ? 'QRIS' : 'Transfer Bank';
        const refundDateRaw = String(body.refundDate || pendingReq.refundDate || '').trim();
        const refundDate = /^\d{4}-\d{2}-\d{2}$/.test(refundDateRaw)
          ? refundDateRaw
          : nowIso.slice(0, 10);
        const sendWhatsApp =
          body.sendWhatsApp !== undefined
            ? Boolean(body.sendWhatsApp)
            : pendingReq.sendWhatsApp !== false;
        const cancelReason = String(pendingReq.reason || 'Pembatalan acara');

        // 1. Reject any pending incoming transfer proofs
        const pendingToReject = allTxs.filter(
          (t) =>
            String(t.bookingId || '') === bookingId &&
            String(t.direction || '') === 'in' &&
            String(t.verificationStatus || '') === 'pending'
        );
        if (pendingToReject.length > 0) {
          await upsertSupabaseRows(
            creds.url,
            creds.serviceKey,
            'mua_payment_transactions',
            pendingToReject.map((ptx) =>
              mapTxToRow(
                {
                  ...ptx,
                  verificationStatus: 'rejected',
                  rejectionReason: 'Acara dibatalkan',
                  verifiedBy: actorName,
                  verifiedAt: nowIso,
                },
                tid
              )
            )
          );
        }

        // 2. If refundAmount > 0, auto-create CR... expense awaiting transfer proof & bank ref (do NOT deduct Kas/Bank yet)
        let createdExpense: Record<string, unknown> | null = null;
        if (refundAmount > 0) {
          const { existingCfg, existingMeta, expenses } = readTenantExpensesFromConfigRow(configRows[0]);
          const tCode = normalizeTenantCode(String(tenantRows[0]?.tenant_code || '01'));
          const crCode = generateServerCrExpenseCode(expenses, refundDate, tCode);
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
          const nextExpenses = [createdExpense, ...expenses];
          const nextCfg = {
            ...existingCfg,
            catalogMeta: {
              ...existingMeta,
              expenses: nextExpenses,
            },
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
          await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
            {
              id: tid,
              tenant_id: sanitizeTenantId(tid),
              profile: safeProfile,
              homepage_config: safeHomepageConfig,
              integration_config: nextCfg,
              updated_at: nowIso,
            },
          ]);
        }

        // 3. Update booking status to cancelled with full audit trail & CR link
        const updatedBooking: Record<string, unknown> = {
          ...target,
          status: 'cancelled',
          cancelledAt: nowIso,
          cancelledBy: actorName,
          cancellationReason: cancelReason,
          refundPolicy,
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
            refundPolicy,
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
        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
          mapBookingToRow(updatedBooking, tid),
        ]);

        // 4. Best-effort WhatsApp notifications
        let clientNotified = false;
        let ownerNotified = false;
        if (sendWhatsApp) {
          try {
            const clientPhone = normalizeServerPhone(String(target.clientPhone || ''));
            const refundText =
              refundAmount > 0 && createdExpense
                ? `Pengembalian Dana (Refund): *Rp ${refundAmount.toLocaleString('id-ID')}* (${refundPercent}%) via ${refundMethod}\nNomor Pengeluaran: *${String(createdExpense.expenseCode)}* (sedang menunggu proses transfer & bukti bank)`
                : 'Kebijakan Dana: *Tidak ada pengembalian dana (DP Hangus / 0%)*';

            if (clientPhone) {
              const clientMsg = [
                `*Pemberitahuan Pembatalan Acara* — ${atelierName}`,
                '',
                `Halo Kak *${String(target.clientName || 'Pelanggan')}*,`,
                `Dengan ini kami mengonfirmasi bahwa pembatalan jadwal pesanan Anda telah disetujui.`,
                '',
                `Dokumen: SO ${soCode} / IN ${inCode}${blCode !== '-' ? ` / BL ${blCode}` : ''}`,
                `Alasan: ${cancelReason}`,
                refundText,
                '',
                refundAmount > 0
                  ? 'Kami akan mengirimkan informasi kembali setelah transfer refund selesai beserta nomor referensinya.'
                  : 'Jika ada pertanyaan lebih lanjut, silakan hubungi admin kami. Terima kasih.',
              ].join('\n');
              const cRes = await sendFonnteServerMessage(clientPhone, clientMsg, tid);
              clientNotified = Boolean(cRes.status);
            }

            if (ownerPhone) {
              const ownerMsg = [
                `*Approval Pembatalan Disetujui* — ${atelierName}`,
                '',
                `Disetujui oleh: *${actorName}*`,
                `Client: ${String(target.clientName || '-')}`,
                `Dokumen: SO ${soCode} / IN ${inCode}${blCode !== '-' ? ` / BL ${blCode}` : ''}`,
                `Alasan: ${cancelReason}`,
                refundText,
                createdExpense
                  ? '\nLangkah selanjutnya: buka menu *Pengeluaran*, klik *Edit* pada nomor CR di atas, upload bukti transfer & isi referensi bank agar saldo kas terpotong.'
                  : '',
              ]
                .filter(Boolean)
                .join('\n');
              const oRes = await sendFonnteServerMessage(ownerPhone, ownerMsg, tid);
              ownerNotified = Boolean(oRes.status);
            }
          } catch {
            // best effort
          }
        }

        res.json({
          ok: true,
          action: 'approve',
          booking: updatedBooking,
          createdExpense,
          refundTransaction: null,
          rejectedPendingCount: pendingToReject.length,
          clientNotified,
          ownerNotified,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memproses approval pembatalan.',
        });
      }
    }
  );

  app.post(
    '/api/expenses/:id/disburse-refund',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.status(503).json({ error: 'Database belum terkonfigurasi di server.' });
        return;
      }

      const expenseId = String(req.params.id || '').trim();
      const tid = req.effectiveTenantId || 'default';
      const body = (req.body || {}) as Record<string, unknown>;
      const bankReference = String(body.bankReference || '').trim().slice(0, 120);
      const safeReceiptUrl = sanitizeSafeDisplayUrl(body.receiptUrl, { allowPdfDataUrl: true });
      const sendWhatsApp = body.sendWhatsApp !== false;

      if (!expenseId) {
        res.status(400).json({ error: 'ID pengeluaran tidak valid.' });
        return;
      }
      if (!safeReceiptUrl) {
        res.status(400).json({ error: 'Bukti transfer refund wajib diunggah sebelum menyimpan.' });
        return;
      }
      if (bankReference.length < 2) {
        res.status(400).json({ error: 'Nomor referensi bank wajib diisi.' });
        return;
      }

      try {
        const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
        const [configRows, cashRows, txRows, bookingRows, tenantRows] = await Promise.all([
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_atelier_config',
            `id=eq.${encodeURIComponent(tid)}&select=profile,homepage_config,integration_config`
          ),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_cash_accounts', tenantFilter).catch(() => []),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_payment_transactions', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_bookings', tenantFilter),
          selectSupabaseTable(
            creds.url,
            creds.serviceKey,
            'mua_tenants',
            `id=eq.${encodeURIComponent(tid)}&select=tenant_code,name`
          ).catch(() => []),
        ]);

        const { existingCfg, existingMeta, expenses } = readTenantExpensesFromConfigRow(configRows[0]);
        const targetIdx = expenses.findIndex((e) => String(e.id || '') === expenseId);
        if (targetIdx === -1) {
          res.status(404).json({ error: 'Dokumen pengeluaran refund (CR) tidak ditemukan.' });
          return;
        }
        const targetExp = expenses[targetIdx];
        const isCrRefund =
          Boolean(targetExp.isCancellationRefund) ||
          String(targetExp.expenseCode || '').toUpperCase().startsWith('CR');
        if (!isCrRefund) {
          res.status(400).json({ error: 'Dokumen ini bukan pengeluaran refund pembatalan (CR).' });
          return;
        }
        if (String(targetExp.status || '') === 'rejected') {
          res.status(409).json({ error: 'Pengeluaran refund yang ditolak tidak dapat dicairkan.' });
          return;
        }

        const accounts = cashRows.map(mapRowToCashAccount) as Array<Record<string, unknown>>;
        const requestedAccId = String(body.cashAccountId || targetExp.cashAccountId || '').trim();
        if (!requestedAccId) {
          res.status(400).json({ error: 'Akun Kas / Bank sumber refund wajib dipilih.' });
          return;
        }
        const matchedAcc = accounts.find((a) => String(a.id || '') === requestedAccId);
        if (!matchedAcc) {
          res.status(400).json({ error: 'Akun Kas / Bank sumber refund tidak valid.' });
          return;
        }
        const refundAccountId = String(matchedAcc.id || '');
        const refundAccountName = String(matchedAcc.name || '');

        const mRaw = String(body.refundMethod || targetExp.refundMethod || 'Transfer Bank').trim();
        const refundMethod: 'Transfer Bank' | 'Tunai' | 'QRIS' =
          mRaw === 'Tunai' ? 'Tunai' : mRaw === 'QRIS' ? 'QRIS' : 'Transfer Bank';
        const nowIso = new Date().toISOString();
        const dateRaw = String(body.date || targetExp.date || '').trim();
        const refundDate = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : nowIso.slice(0, 10);
        const actorName = req.authUser!.name || req.authUser!.username || req.authUser!.email;
        const amount = Math.max(0, Math.round(Number(targetExp.amount) || 0));
        if (amount <= 0) {
          res.status(400).json({ error: 'Nominal refund tidak valid.' });
          return;
        }

        const allTxs = txRows.map(mapRowToTx) as Array<Record<string, unknown>>;
        const allBookings = bookingRows.map(mapRowToBooking) as Array<Record<string, unknown>>;
        const linkedBookingId = String(targetExp.linkedBookingId || '');
        const linkedBooking = linkedBookingId
          ? allBookings.find((b) => String(b.id || '') === linkedBookingId) || null
          : null;
        const docRef = String(
          targetExp.linkedBookingCode ||
            linkedBooking?.inCode ||
            linkedBooking?.blCode ||
            linkedBooking?.soCode ||
            linkedBooking?.bookingCode ||
            '-'
        );
        const crCode = String(targetExp.expenseCode || '');

        // Idempotent: reuse existing refund transaction if already disbursed once
        const existingTxId = String(targetExp.refundTransactionId || '');
        const existingTx = existingTxId
          ? allTxs.find((t) => String(t.id || '') === existingTxId)
          : null;
        const tCode = normalizeTenantCode(String(tenantRows[0]?.tenant_code || '01'));
        const refundReceiptCode = existingTx
          ? String(existingTx.receiptCode || targetExp.refundReceiptCode || '')
          : generateServerRefundCode(allTxs, refundDate, tCode);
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

        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_payment_transactions', [
          mapTxToRow(refundTx, tid),
        ]);

        const updatedExpense: Record<string, unknown> = {
          ...targetExp,
          date: refundDate,
          cashAccountId: refundAccountId,
          accountName: refundAccountName,
          refundMethod,
          bankReference,
          receiptUrl: safeReceiptUrl,
          description:
            body.description !== undefined
              ? String(body.description).trim().slice(0, 1000)
              : targetExp.description,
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
        await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_atelier_config', [
          {
            id: tid,
            tenant_id: sanitizeTenantId(tid),
            profile: safeProfile,
            homepage_config: safeHomepageConfig,
            integration_config: {
              ...existingCfg,
              catalogMeta: {
                ...existingMeta,
                expenses: nextExpenses,
              },
            },
            updated_at: nowIso,
          },
        ]);

        let updatedBooking: Record<string, unknown> | null = null;
        if (linkedBooking) {
          const prevReq =
            linkedBooking.cancellationRequest &&
            typeof linkedBooking.cancellationRequest === 'object'
              ? (linkedBooking.cancellationRequest as Record<string, unknown>)
              : null;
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
              ? {
                  ...prevReq,
                  refundAccountId,
                  refundAccountName,
                  refundMethod,
                  refundDate,
                  refundReceiptUrl: safeReceiptUrl,
                  refundReceiptCode,
                  refundBankRef: bankReference,
                  refundExpenseId: expenseId,
                  refundExpenseCode: crCode,
                }
              : undefined,
          };
          await upsertSupabaseRows(creds.url, creds.serviceKey, 'mua_bookings', [
            mapBookingToRow(updatedBooking, tid),
          ]);
        }

        let clientNotified = false;
        let ownerNotified = false;
        if (sendWhatsApp && !existingTx) {
          try {
            const profileVal =
              configRows[0]?.profile && typeof configRows[0].profile === 'object'
                ? (configRows[0].profile as Record<string, unknown>)
                : {};
            const atelierName = String(profileVal.atelierName || tenantRows[0]?.name || 'Bisnis');
            const ownerPhone = normalizeServerPhone(
              String(profileVal.ownerNotificationPhone || profileVal.whatsappNumber || '')
            );
            const clientPhone = normalizeServerPhone(String(linkedBooking?.clientPhone || ''));
            const msgLines = [
              `*Bukti Transfer Refund Pembatalan* — ${atelierName}`,
              '',
              linkedBooking ? `Halo Kak *${String(linkedBooking.clientName || 'Pelanggan')}*,` : '',
              `Dana refund pembatalan pesanan *${docRef}* telah ditransfer.`,
              '',
              `Nomor Pengeluaran: *${crCode}*`,
              `Nomor Kuitansi Kas: *${refundReceiptCode}*`,
              `Nominal: *Rp ${amount.toLocaleString('id-ID')}*`,
              `Metode: ${refundMethod} (${refundAccountName})`,
              `Referensi Bank: *${bankReference}*`,
              `Tanggal Transfer: ${refundDate}`,
              '',
              'Silakan cek mutasi rekening Anda. Terima kasih.',
            ]
              .filter((line, i, arr) => line !== '' || arr[i - 1] !== '')
              .join('\n');

            if (clientPhone) {
              const cRes = await sendFonnteServerMessage(clientPhone, msgLines, tid);
              clientNotified = Boolean(cRes.status);
            }
            if (ownerPhone) {
              const oMsg = [
                `*Refund Pembatalan Selesai (Kas Terpotong)* — ${atelierName}`,
                '',
                `Diproses oleh: *${actorName}*`,
                `Dokumen: *${docRef}* · ${crCode} · ${refundReceiptCode}`,
                `Nominal: *Rp ${amount.toLocaleString('id-ID')}*`,
                `Sumber Kas: ${refundAccountName} (${refundMethod})`,
                `Referensi Bank: *${bankReference}*`,
              ].join('\n');
              const oRes = await sendFonnteServerMessage(ownerPhone, oMsg, tid);
              ownerNotified = Boolean(oRes.status);
            }
          } catch {
            // best effort
          }
        }

        res.json({
          ok: true,
          expense: updatedExpense,
          booking: updatedBooking,
          refundTransaction: refundTx,
          clientNotified,
          ownerNotified,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal mencairkan refund pembatalan.',
        });
      }
    }
  );

  // --- REALTIME ADMIN NOTIFICATION FEED (POLLING) ---
  app.get(
    '/api/admin/notifications',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const creds = getSupabaseCreds();
      if (!creds) {
        res.json({
          ok: true,
          tenantId: req.effectiveTenantId || 'default',
          pendingPaymentsCount: 0,
          pendingBookingsCount: 0,
          totalUnread: 0,
          items: [],
          latestSignature: '0|0|',
        });
        return;
      }

      const tid = req.effectiveTenantId || 'default';
      try {
        const tenantFilter = `tenant_id=eq.${encodeURIComponent(tid)}&select=*`;
        const [txRows, bookingRows] = await Promise.all([
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_payment_transactions', tenantFilter),
          selectSupabaseTable(creds.url, creds.serviceKey, 'mua_bookings', tenantFilter),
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

        res.json({
          ok: true,
          tenantId: tid,
          pendingPaymentsCount: pendingTxs.length,
          pendingBookingsCount: pendingBookings.length,
          pendingCancellationsCount: pendingCancellations.length,
          totalUnread: pendingTxs.length + pendingBookings.length + pendingCancellations.length,
          items,
          latestSignature,
        });
      } catch (err: unknown) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gagal memuat notifikasi terbaru.',
        });
      }
    }
  );

  // --- CLOUDFLARE R2 STORAGE TEST & UPLOAD ---
  app.post(
    '/api/r2/test',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const tid = req.effectiveTenantId || 'default';
      const currentCfg = await readIntegrationConfig(tid);
      const rawAccountId = String(req.body?.r2AccountId || currentCfg.r2AccountId || '').trim();
      const rawBucket = String(req.body?.r2BucketName || currentCfg.r2BucketName || '')
        .trim()
        .toLowerCase();

      const accountId = validateR2AccountId(rawAccountId);
      const bucketName = validateR2BucketName(rawBucket);

      if (!accountId || !bucketName) {
        res.status(400).json({
          success: false,
          message: 'Cloudflare Account ID dan R2 Bucket Name harus diisi dengan format yang valid.',
        });
        return;
      }

      const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
      const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

      if (!accessKeyId || !secretAccessKey) {
        res.status(400).json({
          success: false,
          message:
            'R2_ACCESS_KEY_ID dan R2_SECRET_ACCESS_KEY belum diatur di Environment / Secrets server. Tambahkan keduanya pada panel Secrets lalu muat ulang server.',
        });
        return;
      }

      try {
        const result = await executeR2Request({
          method: 'GET',
          accountId,
          bucketName,
          queryParams: { 'list-type': '2', 'max-keys': '1' },
          accessKeyId,
          secretAccessKey,
        });

        if (result.ok) {
          res.json({
            success: true,
            message: `Koneksi ke Cloudflare R2 bucket "${bucketName}" berhasil! Storage siap menerima unggahan media.`,
          });
          return;
        }

        res.status(400).json({
          success: false,
          message: `Cloudflare R2 merespon HTTP ${result.status}. Periksa kembali Account ID, Bucket Name, dan R2 API Token (Object Read & Write).`,
        });
      } catch (err: unknown) {
        res.status(502).json({
          success: false,
          message: `Gagal menghubungi endpoint R2: ${
            err instanceof Error ? err.message : 'Network error'
          }`,
        });
      }
    }
  );

  app.post(
    '/api/media/upload',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const caller = req.authUser!;
      const folder = sanitizeFolder(req.body?.folder);

      if (caller.role === 'Client' && folder !== 'receipts') {
        res.status(403).json({
          error: 'Akun Client hanya diizinkan mengunggah foto bukti pembayaran.',
        });
        return;
      }

      const contentType = String(req.body?.contentType || '').split(';')[0].trim().toLowerCase();
      const ext = getAllowedMimeExtension(contentType);
      if (!ext) {
        res.status(400).json({
          error: 'Format gambar tidak didukung atau gagal diproses.',
        });
        return;
      }

      const rawBase64 = String(req.body?.base64Data || '');
      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
      if (!cleanBase64) {
        res.status(400).json({ error: 'Konten gambar kosong.' });
        return;
      }

      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
        res.status(400).json({
          error: 'Ukuran file gambar tidak valid atau melebihi batas maksimum 2 MB.',
        });
        return;
      }
      if (!isValidImageBinary(buffer, contentType)) {
        res.status(400).json({
          error: 'File yang dikirim bukan gambar yang valid.',
        });
        return;
      }

      const tid = req.effectiveTenantId || 'default';
      const fileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const objectKey = tid === 'default' ? `${folder}/${fileName}` : `tenants/${tid}/${folder}/${fileName}`;

      const cfg = await readIntegrationConfig(tid);
      const accountId = validateR2AccountId(cfg.r2AccountId);
      const bucketName = validateR2BucketName(cfg.r2BucketName);
      const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
      const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

      if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
        res.status(503).json({
          error:
            'Layanan penyimpanan media belum tersedia. Hubungi Super Admin untuk mengaktifkan penyimpanan.',
        });
        return;
      }

      try {
        const uploadRes = await executeR2Request({
          method: 'PUT',
          accountId,
          bucketName,
          objectKey,
          accessKeyId,
          secretAccessKey,
          contentType,
          bodyBuffer: buffer,
        });

        if (!uploadRes.ok) {
          res.status(502).json({
            error: 'Gagal mengunggah gambar. Silakan coba lagi.',
          });
          return;
        }

        const url = buildPublicMediaUrl(cfg.r2PublicDomain, objectKey);
        res.status(201).json({
          ok: true,
          url,
          key: objectKey,
          format: ext === 'jpg' ? 'jpeg' : ext,
          contentType,
          storage: 'cloudflare_r2',
        });
      } catch (err: unknown) {
        res.status(502).json({
          error:
            req.authUser?.role === 'Super Admin' && err instanceof Error
              ? `Gagal menghubungi Cloudflare R2: ${err.message}`
              : 'Gagal mengunggah gambar. Silakan coba lagi.',
        });
      }
    }
  );

  async function handleServeR2Media(req: Request, res: Response, tenantPrefix?: string) {
    const folder = sanitizeFolder(req.params.folder);
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]{4,120}$/.test(filename) || filename.includes('..')) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }

    const tid = tenantPrefix ? sanitizeTenantId(tenantPrefix) : 'default';
    const objectKey =
      tenantPrefix && tid !== 'default'
        ? `tenants/${tid}/${folder}/${filename}`
        : `${folder}/${filename}`;

    const cfg = await readIntegrationConfig(tid);
    const accountId = validateR2AccountId(cfg.r2AccountId);
    const bucketName = validateR2BucketName(cfg.r2BucketName);
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

    if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
      res.status(404).json({ error: 'Layanan media belum tersedia.' });
      return;
    }

    try {
      const result = await executeR2Request({
        method: 'GET',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
      });

      if (!result.ok) {
        res.status(404).json({ error: 'Gambar tidak ditemukan.' });
        return;
      }

      res.setHeader('Content-Type', result.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      if (result.contentType.includes('svg')) {
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      }
      res.send(result.bodyBuffer);
    } catch {
      res.status(502).json({ error: 'Gagal memuat gambar.' });
    }
  }

  app.get('/api/media/r2/tenants/:tenantId/:folder/:filename', async (req: Request, res: Response) => {
    await handleServeR2Media(req, res, String(req.params.tenantId || 'default'));
  });

  app.get('/api/media/r2/:folder/:filename', async (req: Request, res: Response) => {
    await handleServeR2Media(req, res);
  });

  async function handleDeleteR2Media(
    req: AuthenticatedRequest,
    res: Response,
    tenantPrefix?: string
  ) {
    const folder = sanitizeFolder(req.params.folder);
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]{4,120}$/.test(filename) || filename.includes('..')) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }

    const caller = req.authUser!;
    const effectiveTid = req.effectiveTenantId || 'default';
    const targetTid = tenantPrefix ? sanitizeTenantId(tenantPrefix) : 'default';

    if (caller.role !== 'Super Admin' && targetTid !== effectiveTid) {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke media tenant lain.' });
      return;
    }

    const cfg = await readIntegrationConfig(targetTid);
    const accountId = validateR2AccountId(cfg.r2AccountId);
    const bucketName = validateR2BucketName(cfg.r2BucketName);
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

    if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
      res.status(503).json({ error: 'Layanan penyimpanan media belum tersedia.' });
      return;
    }

    const objectKey =
      tenantPrefix && targetTid !== 'default'
        ? `tenants/${targetTid}/${folder}/${filename}`
        : `${folder}/${filename}`;
    try {
      const result = await executeR2Request({
        method: 'DELETE',
        accountId,
        bucketName,
        objectKey,
        accessKeyId,
        secretAccessKey,
      });
      if (!result.ok && result.status !== 204 && result.status !== 404) {
        res.status(502).json({ error: 'Gagal menghapus media. Silakan coba lagi.' });
        return;
      }
      res.json({ ok: true, key: objectKey });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menghapus media. Silakan coba lagi.',
      });
    }
  }

  app.delete(
    '/api/media/r2/tenants/:tenantId/:folder/:filename',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      await handleDeleteR2Media(req, res, String(req.params.tenantId || 'default'));
    }
  );

  app.delete(
    '/api/media/r2/:folder/:filename',
    requireAuth,
    requireRole(['Super Admin', 'Owner', 'Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      await handleDeleteR2Media(req, res);
    }
  );

  // --- SUPABASE DATABASE PROXY ROUTES (Super Admin only; service role key strictly pinned to env SUPABASE_URL) ---
  app.post(
    '/api/supabase/test',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const serverCreds = getSupabaseCreds();
      const requestedRawUrl = String(req.body?.supabaseUrl || '').trim();
      const requestedSafeUrl = requestedRawUrl ? validateSafeHttpsUrl(requestedRawUrl) : null;
      const isMatchingEnvUrl =
        Boolean(serverCreds) && (!requestedSafeUrl || requestedSafeUrl === serverCreds!.url);

      const targetUrl = isMatchingEnvUrl ? serverCreds!.url : requestedSafeUrl;
      const anonKey = String(req.body?.supabaseAnonKey || '').trim();
      const usingServiceRole = Boolean(isMatchingEnvUrl && serverCreds?.serviceKey);
      const apiKey = usingServiceRole ? serverCreds!.serviceKey : anonKey;

      if (!targetUrl || !apiKey) {
        res.status(400).json({
          success: false,
          message: usingServiceRole
            ? 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum lengkap.'
            : 'Untuk menguji URL Supabase berbeda dari environment server, wajib sertakan Anon Key (Service Role Key tidak pernah dikirim ke URL eksternal).',
        });
        return;
      }

      try {
        const result = await testSupabaseTables(targetUrl, apiKey);
        res.json({
          ...result,
          usingServiceRole,
        });
      } catch (err: unknown) {
        res.status(502).json({
          success: false,
          message: err instanceof Error ? err.message : 'Gagal menghubungi Supabase.',
        });
      }
    }
  );

  app.post(
    '/api/supabase/push',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const tid = req.effectiveTenantId || 'default';
      const serverCreds = getSupabaseCreds();
      if (!serverCreds) {
        res.status(400).json({
          success: false,
          message:
            'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diatur di Environment / Secrets server. Karena RLS ketat aktif di database, sinkronisasi Push wajib menggunakan kredensial server.',
        });
        return;
      }

      const snapshot = (req.body?.data || {}) as AtelierDbPayload;
      try {
        const { counts } = await pushStoreToSupabase(
          serverCreds.url,
          serverCreds.serviceKey,
          snapshot,
          tid
        );
        res.json({
          success: true,
          message: 'Seluruh data berhasil disinkronkan ke database Supabase.',
          counts,
        });
      } catch (err: unknown) {
        res.status(502).json({
          success: false,
          message: err instanceof Error ? err.message : 'Gagal push data ke Supabase.',
        });
      }
    }
  );

  app.post(
    '/api/supabase/pull',
    requireAuth,
    requireRole(['Super Admin']),
    async (req: AuthenticatedRequest, res: Response) => {
      const tid = req.effectiveTenantId || 'default';
      const serverCreds = getSupabaseCreds();
      if (!serverCreds) {
        res.status(400).json({
          success: false,
          message:
            'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diatur di Environment / Secrets server. Karena RLS ketat aktif di database, penarikan data sensitif wajib menggunakan kredensial server.',
        });
        return;
      }

      try {
        const pulled = await pullStoreFromSupabase(serverCreds.url, serverCreds.serviceKey, tid);
        res.json({
          success: true,
          message: 'Data berhasil ditarik langsung dari database Supabase.',
          data: pulled,
        });
      } catch (err: unknown) {
        res.status(502).json({
          success: false,
          message: err instanceof Error ? err.message : 'Gagal menarik data dari Supabase.',
        });
      }
    }
  );

  // Unknown API routes return JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Helper to resolve public origin for canonical URLs, OG image URLs, robots.txt & sitemap.xml
  const resolveOriginFromRequest = (req: Request): string => {
    const rawProto = getHeaderFirst(req, 'x-forwarded-proto').split(',')[0].trim();
    const proto = rawProto === 'https' || rawProto === 'http' ? rawProto : req.protocol || 'http';
    const rawHost =
      getHeaderFirst(req, 'x-forwarded-host').split(',')[0].trim() ||
      String(req.headers.host || '').split(',')[0].trim();
    if (rawHost && !/[\s/\\]/.test(rawHost)) {
      return `${proto}://${rawHost}`;
    }
    return String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  };

  const renderSeoHtmlForRequest = async (req: Request, rawHtml: string): Promise<string> => {
    try {
      const origin = resolveOriginFromRequest(req);
      const pathname = req.path || '/';
      const domainTenant = await resolveDomainTenant(req);
      const platformSeo = await readPlatformSeoConfig();
      let profile: SeoInputProfile | null = null;
      let homepageConfig: SeoInputHomepage | null = null;

      const creds = getSupabaseCreds();
      if (creds) {
        const rows = await selectSupabaseTable(
          creds.url,
          creds.serviceKey,
          'mua_atelier_config',
          `id=eq.${encodeURIComponent(domainTenant.id)}&select=profile,homepage_config`
        ).catch(() => []);
        const row = rows[0];
        if (row && typeof row === 'object') {
          if (row.profile && typeof row.profile === 'object') {
            profile = row.profile as SeoInputProfile;
          }
          if (row.homepage_config && typeof row.homepage_config === 'object') {
            homepageConfig = row.homepage_config as SeoInputHomepage;
          }
        }
      }

      const meta = resolveTenantSeoMeta({
        profile,
        homepageConfig,
        platformSeo,
        tenantName: domainTenant.name,
        origin,
        pathname,
        pageTitleOverride:
          domainTenant.status === 'suspended'
            ? `${profile?.atelierName || domainTenant.name || 'Layanan'} — Nonaktif Sementara`
            : undefined,
      });
      const jsonLd =
        domainTenant.status === 'suspended'
          ? []
          : buildTenantJsonLd({ meta, profile, homepageConfig, origin });

      return injectSeoIntoHtml(rawHtml, meta, jsonLd);
    } catch {
      return rawHtml;
    }
  };

  // Dynamic robots.txt and sitemap.xml per domain
  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = resolveOriginFromRequest(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(origin));
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const origin = resolveOriginFromRequest(req);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemapXml(origin));
  });

  // Frontend middleware / static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(async (req: Request, res: Response, next: NextFunction) => {
      const accept = String(req.headers.accept || '');
      const reqPath = req.path || '/';
      const isHtmlNav =
        req.method === 'GET' &&
        accept.includes('text/html') &&
        !reqPath.startsWith('/api/') &&
        !reqPath.startsWith('/@') &&
        !reqPath.startsWith('/src/') &&
        !reqPath.startsWith('/node_modules/') &&
        !/\.[a-zA-Z0-9]{1,8}$/.test(reqPath);
      if (!isHtmlNav) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const seoHtml = await renderSeoHtmlForRequest(req, transformed);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(seoHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req: Request, res: Response) => {
      try {
        const rawHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
        const seoHtml = await renderSeoHtmlForRequest(req, rawHtml);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(seoHtml);
      } catch {
        res.sendFile(indexHtmlPath);
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Aura Atelier server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
