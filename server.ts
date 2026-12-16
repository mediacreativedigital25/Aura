import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  readAtelierDb,
  writeAtelierDb,
  readIntegrationConfig,
  writeIntegrationConfig,
  getEnvDiagnostics,
  validateSafeHttpsUrl,
  validateR2AccountId,
  validateR2BucketName,
  sanitizeFolder,
  resolveSafeUploadPath,
  getAllowedMimeExtension,
  executeR2Request,
  buildPublicMediaUrl,
  testSupabaseTables,
  pushStoreToSupabase,
  pullStoreFromSupabase,
  testFonnteServerDevice,
  sendFonnteServerMessage,
  normalizeServerPhone,
  ensureStorageDirs,
  type AtelierDbPayload,
} from './serverIntegrations.ts';
import {
  DEFAULT_MESSAGE_TEMPLATES,
  renderMessageTemplate,
} from './src/lib/messageTemplates.ts';
import type { MessageTemplatesMap } from './src/types/mua.ts';

type UserRole = 'Super Admin' | 'Owner' | 'Admin' | 'Client';

interface StoredUser {
  id: string;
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
  role: UserRole;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
}

const VALID_ROLES: UserRole[] = ['Super Admin', 'Owner', 'Admin', 'Client'];
const DATA_DIR = path.resolve(process.cwd(), '.data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getAuthSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return process.env.AUTH_SECRET;
  }
  ensureDataDir();
  const secretFile = path.join(DATA_DIR, 'auth_secret.key');
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, generated, 'utf8');
  return generated;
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

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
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
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
    avatar: user.avatar,
    whatsapp: user.whatsapp,
    createdAt: user.createdAt,
  };
}

function readUsers(): StoredUser[] {
  ensureDataDir();
  if (!fs.existsSync(USERS_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredUser[]) : [];
  } catch {
    return [];
  }
}

function writeUsers(users: StoredUser[]): void {
  ensureDataDir();
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

function ensureInitialSuperAdmin(): void {
  const users = readUsers();
  const superEmail = (
    process.env.SUPER_ADMIN_EMAIL || '64.iklas@gmail.com'
  )
    .trim()
    .toLowerCase();
  const superPassword = process.env.SUPER_ADMIN_PASSWORD || '123456';

  const existingByEmail = users.find(
    (u) => u.email.toLowerCase() === superEmail
  );

  if (!existingByEmail) {
    const hasAnySuperAdmin = users.some((u) => u.role === 'Super Admin');
    if (!hasAnySuperAdmin || process.env.SUPER_ADMIN_EMAIL) {
      const initialAdmin: StoredUser = {
        id: 'user-super-admin-1',
        username: 'iklas',
        email: superEmail,
        name: 'Iklas (Super Admin)',
        role: 'Super Admin',
        passwordHash: hashPassword(superPassword),
        createdAt: new Date().toISOString(),
      };
      users.unshift(initialAdmin);
      writeUsers(users);
    }
  } else if (existingByEmail.role !== 'Super Admin') {
    existingByEmail.role = 'Super Admin';
    writeUsers(users);
  }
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

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(username);
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Sesi login tidak ditemukan atau telah kedaluwarsa.' });
    return;
  }

  const payload = verifyAuthToken(match[1]);
  if (!payload) {
    res.status(401).json({ error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
    return;
  }

  const users = readUsers();
  const user = users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Akun pengguna tidak lagi terdaftar.' });
    return;
  }

  req.authUser = user;
  next();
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

function tryResolveAuthUser(req: Request): StoredUser | null {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const payload = verifyAuthToken(match[1]);
  if (!payload) return null;
  const users = readUsers();
  return users.find((u) => u.id === payload.sub) || null;
}

async function startServer() {
  ensureInitialSuperAdmin();
  ensureStorageDirs();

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
  app.post('/api/auth/login', (req: Request, res: Response) => {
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

    const users = readUsers();
    const user = users.find(
      (u) =>
        u.email.toLowerCase() === identifier ||
        u.username.toLowerCase() === identifier
    );

    if (!user || !verifyPassword(password, user.passwordHash)) {
      recordFailedAuthAttempt(clientIp);
      res.status(401).json({
        error: 'Username/Email atau password salah.',
      });
      return;
    }

    clearAuthAttempts(clientIp);
    const token = createAuthToken(user);
    res.json({
      token,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan pendaftaran. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const username = normalizeUsername(String(req.body?.username || ''));
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (name.length < 2) {
      res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!isValidUsername(username)) {
      res.status(400).json({
        error: 'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.',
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

    const users = readUsers();
    if (users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
      return;
    }
    if (users.some((u) => u.username.toLowerCase() === username)) {
      res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
      return;
    }

    // Strict server-side enforcement: public registration ALWAYS assigns Client role
    const newUser: StoredUser = {
      id: `user-${crypto.randomUUID()}`,
      username,
      email,
      name,
      role: 'Client',
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };

    users.push(newUser);
    writeUsers(users);

    const token = createAuthToken(newUser);
    res.status(201).json({
      token,
      user: sanitizeUser(newUser),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: sanitizeUser(req.authUser!) });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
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

    const users = readUsers();
    const target = users.find((u) => u.id === req.authUser!.id);
    if (!target) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }

    if (!verifyPassword(currentPassword, target.passwordHash)) {
      res.status(401).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }

    target.passwordHash = hashPassword(newPassword);
    writeUsers(users);
    res.json({ ok: true, message: 'Password berhasil diperbarui.' });
  });

  app.post('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;
    const avatar = req.body?.avatar !== undefined ? String(req.body.avatar).trim() : undefined;
    const whatsappRaw = req.body?.whatsapp !== undefined ? String(req.body.whatsapp).trim() : undefined;

    const users = readUsers();
    const target = users.find((u) => u.id === req.authUser!.id);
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
          res.status(400).json({ error: 'Format nomor WhatsApp tidak valid (gunakan 8-16 digit angka).' });
          return;
        }
        target.whatsapp = cleaned;
      } else {
        target.whatsapp = '';
      }
    }

    if (avatar !== undefined) {
      target.avatar = avatar;
    }

    writeUsers(users);
    res.json({ ok: true, user: sanitizeUser(target), message: 'Profil berhasil diperbarui.' });
  });

  // --- USER & ROLE MANAGEMENT ROUTES (Super Admin & Owner only) ---
  app.get(
    '/api/users',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    (_req: AuthenticatedRequest, res: Response) => {
      const users = readUsers();
      res.json({ users: users.map(sanitizeUser) });
    }
  );

  app.post(
    '/api/users',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    (req: AuthenticatedRequest, res: Response) => {
      const caller = req.authUser!;
      const name = String(req.body?.name || '').trim();
      const username = normalizeUsername(String(req.body?.username || ''));
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const role = req.body?.role as UserRole;

      if (!VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'Role tidak valid.' });
        return;
      }

      // Hierarchy check: Owner can only create Admin or Client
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
          error: 'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.',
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

      const users = readUsers();
      if (users.some((u) => u.email.toLowerCase() === email)) {
        res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
        return;
      }
      if (users.some((u) => u.username.toLowerCase() === username)) {
        res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
        return;
      }

      const newUser: StoredUser = {
        id: `user-${crypto.randomUUID()}`,
        username,
        email,
        name,
        role,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };

      users.push(newUser);
      writeUsers(users);
      res.status(201).json({ user: sanitizeUser(newUser) });
    }
  );

  app.patch(
    '/api/users/:id',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    (req: AuthenticatedRequest, res: Response) => {
      const caller = req.authUser!;
      const targetId = String(req.params.id);
      const users = readUsers();
      const target = users.find((u) => u.id === targetId);

      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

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
          const superAdminCount = users.filter((u) => u.role === 'Super Admin').length;
          if (superAdminCount <= 1) {
            res.status(400).json({
              error: 'Harus selalu ada minimal satu akun Super Admin.',
            });
            return;
          }
        }
        target.role = nextRole;
      }

      if (req.body?.name !== undefined) {
        const name = String(req.body.name).trim();
        if (name.length < 2) {
          res.status(400).json({ error: 'Nama minimal 2 karakter.' });
          return;
        }
        target.name = name;
      }

      if (req.body?.username !== undefined) {
        const username = normalizeUsername(String(req.body.username));
        if (!isValidUsername(username)) {
          res.status(400).json({ error: 'Format username tidak valid.' });
          return;
        }
        if (
          users.some(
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
          users.some(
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
        target.avatar = String(req.body.avatar).trim();
      }

      writeUsers(users);
      res.json({ user: sanitizeUser(target) });
    }
  );

  app.delete(
    '/api/users/:id',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    (req: AuthenticatedRequest, res: Response) => {
      const caller = req.authUser!;
      const targetId = String(req.params.id);
      const users = readUsers();
      const targetIndex = users.findIndex((u) => u.id === targetId);

      if (targetIndex === -1) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

      const target = users[targetIndex];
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
        const superAdminCount = users.filter((u) => u.role === 'Super Admin').length;
        if (superAdminCount <= 1) {
          res.status(400).json({
            error: 'Tidak dapat menghapus Super Admin terakhir.',
          });
          return;
        }
      }

      users.splice(targetIndex, 1);
      writeUsers(users);
      res.json({ ok: true });
    }
  );

  // --- PERSISTENT DATABASE STORE ROUTES ---
  let lastSupabasePullAt = 0;
  let inFlightSupabasePull: Promise<AtelierDbPayload | null> | null = null;

  async function resolveLatestDb(forceRefresh = false): Promise<AtelierDbPayload> {
    let db = readAtelierDb();
    const integrations = readIntegrationConfig();
    const safeUrl = validateSafeHttpsUrl(integrations.supabaseUrl);
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

    const dbHasCoreData = Boolean(
      Array.isArray(db.packages) ||
        Array.isArray(db.bookings) ||
        Array.isArray(db.portfolio) ||
        db.profile
    );

    const shouldPullSupabase =
      Boolean(safeUrl && serviceKey) &&
      (forceRefresh ||
        !dbHasCoreData ||
        (integrations.supabaseSyncEnabled && Date.now() - lastSupabasePullAt > 15000));

    if (shouldPullSupabase && safeUrl && serviceKey) {
      try {
        if (!inFlightSupabasePull) {
          inFlightSupabasePull = pullStoreFromSupabase(safeUrl, serviceKey)
            .then((pulled) => {
              const hasPulledRows = Boolean(
                (pulled.packages && pulled.packages.length > 0) ||
                  (pulled.bookings && pulled.bookings.length > 0) ||
                  (pulled.portfolio && pulled.portfolio.length > 0) ||
                  (pulled.reviews && pulled.reviews.length > 0) ||
                  (pulled.schedule && pulled.schedule.length > 0) ||
                  (pulled.cashAccounts && pulled.cashAccounts.length > 0) ||
                  (pulled.paymentTransactions && pulled.paymentTransactions.length > 0) ||
                  pulled.profile ||
                  pulled.homepageConfig
              );
              if (hasPulledRows || dbHasCoreData) {
                const updated = writeAtelierDb(pulled);
                lastSupabasePullAt = Date.now();
                return updated;
              }
              lastSupabasePullAt = Date.now();
              return null;
            })
            .catch((err) => {
              console.warn('Bootstrap Supabase pull warning:', err);
              return null;
            })
            .finally(() => {
              inFlightSupabasePull = null;
            });
        }
        const refreshed = await inFlightSupabasePull;
        if (refreshed) {
          db = refreshed;
        }
      } catch {
        // Fallback to local db
      }
    }

    return db;
  }

  app.get('/api/store/bootstrap', async (req: Request, res: Response) => {
    const authUser = tryResolveAuthUser(req);
    const forceRefresh = req.query.refresh === '1';
    const db = await resolveLatestDb(forceRefresh);
    const integrations = readIntegrationConfig();

    const isStaff =
      authUser && ['Super Admin', 'Owner', 'Admin'].includes(authUser.role);
    const isClient = authUser && authUser.role === 'Client';

    const allBookings = Array.isArray(db.bookings)
      ? (db.bookings as Array<Record<string, unknown>>)
      : [];

    const publicReviews = Array.isArray(db.reviews)
      ? (db.reviews as Array<Record<string, unknown>>).filter(
          (r) => isStaff || r.isPublished !== false
        )
      : undefined;

    const activePublicPromotions = Array.isArray(db.promotions)
      ? (db.promotions as Array<Record<string, unknown>>).filter(
          (p) => p.isActive !== false
        )
      : undefined;

    if (isStaff) {
      res.json({
        roleScope: 'staff',
        data: db,
        integrations: {
          supabaseUrl: integrations.supabaseUrl,
          supabaseAnonKey: integrations.supabaseAnonKey,
          supabaseSyncEnabled: integrations.supabaseSyncEnabled,
          r2AccountId: integrations.r2AccountId,
          r2BucketName: integrations.r2BucketName,
          r2PublicDomain: integrations.r2PublicDomain,
          autoSendConfirmation: integrations.autoSendConfirmation,
          autoSendReminderH3: integrations.autoSendReminderH3,
          autoSendReminderH1: integrations.autoSendReminderH1,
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
      : undefined;

    res.json({
      roleScope: isClient ? 'client' : 'public',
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

      const saved = writeAtelierDb(patch);

      const integrations = readIntegrationConfig();
      const safeUrl = validateSafeHttpsUrl(integrations.supabaseUrl);
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

      if (integrations.supabaseSyncEnabled && safeUrl && serviceKey) {
        pushStoreToSupabase(safeUrl, serviceKey, patch, saved)
          .then(() => {
            lastSupabasePullAt = Date.now();
          })
          .catch((err) => {
            console.error('Background Supabase sync warning:', err);
          });
      }

      res.json({ ok: true, updatedAt: saved.updatedAt });
    }
  );

  app.post('/api/public/bookings', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan pemesanan dalam waktu singkat. Silakan coba beberapa menit lagi.',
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
      cartItems: rawCartItems,
      paymentPlan: validPaymentPlan,
      selectedBankAccountId: booking.selectedBankAccountId
        ? String(booking.selectedBankAccountId).trim().slice(0, 80)
        : undefined,
      selectedBankName: booking.selectedBankName
        ? String(booking.selectedBankName).trim().slice(0, 120)
        : undefined,
      subtotalPrice:
        booking.subtotalPrice !== undefined && booking.subtotalPrice !== null
          ? Math.max(0, Number(booking.subtotalPrice) || 0)
          : undefined,
      discount:
        booking.discount !== undefined && booking.discount !== null
          ? Math.max(0, Number(booking.discount) || 0)
          : 0,
      promoCode: booking.promoCode ? String(booking.promoCode).trim().toUpperCase().slice(0, 40) : undefined,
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
    };

    const db = readAtelierDb();
    const existing = Array.isArray(db.bookings)
      ? (db.bookings as Array<Record<string, unknown>>)
      : [];
    const nextBookings = [
      sanitizedBooking,
      ...existing.filter((item) => item.id !== sanitizedBooking.id),
    ];

    let nextPromotions: Array<Record<string, unknown>> | undefined;
    if (sanitizedBooking.promoId && Array.isArray(db.promotions)) {
      nextPromotions = (db.promotions as Array<Record<string, unknown>>).map((p) =>
        p.id === sanitizedBooking.promoId
          ? { ...p, usageCount: (Number(p.usageCount) || 0) + 1 }
          : p
      );
    }

    const dbPatch: Partial<AtelierDbPayload> = nextPromotions
      ? { bookings: nextBookings, promotions: nextPromotions }
      : { bookings: nextBookings };
    const savedPublicBookingDb = writeAtelierDb(dbPatch);

    // Server-side automatic Fonnte confirmation if token is set in Secrets
    const integrations = readIntegrationConfig();
    const safeSupabaseUrl = validateSafeHttpsUrl(integrations.supabaseUrl);
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
    if (integrations.supabaseSyncEnabled && safeSupabaseUrl && supabaseServiceKey) {
      pushStoreToSupabase(
        safeSupabaseUrl,
        supabaseServiceKey,
        dbPatch,
        savedPublicBookingDb
      ).catch(() => {});
    }
    const hasFonnteSecret = Boolean(process.env.FONNTE_API_TOKEN?.trim());
    const orderCreatedTpl =
      integrations.messageTemplates?.order_created || DEFAULT_MESSAGE_TEMPLATES.order_created;
    const shouldSendOrderCreated =
      Boolean(integrations.autoSendConfirmation) && Boolean(orderCreatedTpl.enabled);
    if (shouldSendOrderCreated && hasFonnteSecret) {
      const profile = (db.profile || {}) as Record<string, unknown>;
      const waMsg = renderMessageTemplate(
        orderCreatedTpl.content,
        sanitizedBooking as never,
        profile as never,
        {
          appUrl: process.env.APP_URL?.trim() || '',
        }
      );

      sendFonnteServerMessage(String(sanitizedBooking.clientPhone), waMsg)
        .then((result) => {
          if (!result.status) return;
          const latestDb = readAtelierDb();
          const currentList = Array.isArray(latestDb.bookings)
            ? (latestDb.bookings as Array<Record<string, unknown>>)
            : [];
          const updatedList = currentList.map((item) => {
            if (item.id !== sanitizedBooking.id) return item;
            const prevStatus = (item.reminderStatus as Record<string, unknown>) || {};
            const prevLogs = Array.isArray(item.reminderLogs) ? item.reminderLogs : [];
            return {
              ...item,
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
                  snippet: `Notifikasi pesanan dibuat terkirim otomatis via server (${String(sanitizedBooking.soCode || sanitizedBooking.bookingCode || '')})`,
                },
                ...prevLogs,
              ],
            };
          });
          writeAtelierDb({ bookings: updatedList });
        })
        .catch(() => {});
    }

    res.status(201).json({
      ok: true,
      autoConfirmationEnabled: Boolean(integrations.autoSendConfirmation && hasFonnteSecret),
    });
  });

  app.post('/api/public/orders/lookup', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan pencarian pesanan. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const orderCode = String(req.body?.orderCode || '').trim().toUpperCase();
    const normPhone = normalizeServerPhone(String(req.body?.phone || ''));
    if (!orderCode || !normPhone) {
      res.status(400).json({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' });
      return;
    }

    const db = readAtelierDb();
    const list = Array.isArray(db.bookings)
      ? (db.bookings as Array<Record<string, unknown>>)
      : [];

    const matched = list.find((b) => {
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

    const bankAccounts = Array.isArray(db.cashAccounts)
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

    res.json({ ok: true, booking: matched, bankAccounts });
  });

  app.post('/api/public/orders/upload-receipt', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan unggah bukti transfer. Silakan coba lagi nanti.',
      });
      return;
    }

    const orderCode = String(req.body?.orderCode || '').trim().toUpperCase();
    const normPhone = normalizeServerPhone(String(req.body?.phone || ''));
    if (!orderCode || !normPhone) {
      res.status(400).json({ error: 'Kode pesanan dan nomor WhatsApp wajib diisi.' });
      return;
    }

    const db = readAtelierDb();
    const list = Array.isArray(db.bookings)
      ? (db.bookings as Array<Record<string, unknown>>)
      : [];

    const matched = list.find((b) => {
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

    const contentType = String(req.body?.contentType || '').trim().toLowerCase();
    const ext = getAllowedMimeExtension(contentType);
    if (!ext) {
      res.status(400).json({
        error: 'Format gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.',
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
    if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
      res.status(400).json({
        error: 'Ukuran file bukti transfer melebihi batas maksimum 8 MB.',
      });
      return;
    }

    const folder = 'receipts';
    const fileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const objectKey = `${folder}/${fileName}`;

    const cfg = readIntegrationConfig();
    const accountId = validateR2AccountId(cfg.r2AccountId);
    const bucketName = validateR2BucketName(cfg.r2BucketName);
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

    let uploadedUrl = '';
    if (accountId && bucketName && accessKeyId && secretAccessKey) {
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
        if (uploadRes.ok) {
          uploadedUrl = buildPublicMediaUrl(cfg.r2PublicDomain, objectKey);
        }
      } catch {
        // Fallback to local server storage below
      }
    }

    if (!uploadedUrl) {
      const targetPath = resolveSafeUploadPath(folder, fileName);
      if (!targetPath) {
        res.status(400).json({ error: 'Path penyimpanan file tidak valid.' });
        return;
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, buffer);
      uploadedUrl = `/uploads/${folder}/${fileName}`;
    }

    const paymentSenderName = req.body?.paymentSenderName
      ? String(req.body.paymentSenderName).trim().slice(0, 120)
      : matched.paymentSenderName;
    const selectedBankName = req.body?.selectedBankName
      ? String(req.body.selectedBankName).trim().slice(0, 120)
      : matched.selectedBankName;

    const nowIso = new Date().toISOString();
    let updatedRecord: Record<string, unknown> = matched;
    const updatedBookings = list.map((b) => {
      if (b.id !== matched.id) return b;
      updatedRecord = {
        ...b,
        paymentReceiptUrl: uploadedUrl,
        paymentReceiptDate: nowIso,
        paymentSenderName,
        selectedBankName,
      };
      return updatedRecord;
    });

    const savedReceiptDb = writeAtelierDb({ bookings: updatedBookings });
    const safeSupabaseUrl = validateSafeHttpsUrl(cfg.supabaseUrl);
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
    if (cfg.supabaseSyncEnabled && safeSupabaseUrl && supabaseServiceKey) {
      pushStoreToSupabase(
        safeSupabaseUrl,
        supabaseServiceKey,
        { bookings: updatedBookings },
        savedReceiptDb
      ).catch(() => {});
    }

    res.status(201).json({ ok: true, url: uploadedUrl, booking: updatedRecord });
  });

  app.post('/api/public/reviews', (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak pengiriman ulasan dalam waktu singkat. Silakan coba beberapa menit lagi.',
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

    const sanitizedReview: Record<string, unknown> = {
      ...review,
      id: String(review.id || `review-${Date.now()}`).slice(0, 80),
      clientName: String(review.clientName).trim().slice(0, 100),
      eventType: String(review.eventType || 'Layanan Rias').trim().slice(0, 80),
      rating: Math.min(5, Math.max(1, Number(review.rating || 5))),
      comment: String(review.comment).trim().slice(0, 1000),
    };

    const db = readAtelierDb();
    const existing = Array.isArray(db.reviews)
      ? (db.reviews as Array<Record<string, unknown>>)
      : [];
    const nextReviews = [
      sanitizedReview,
      ...existing.filter((r) => r.id !== sanitizedReview.id),
    ];
    const savedPublicReviewDb = writeAtelierDb({ reviews: nextReviews });
    const integrations = readIntegrationConfig();
    const safeSupabaseUrl = validateSafeHttpsUrl(integrations.supabaseUrl);
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
    if (integrations.supabaseSyncEnabled && safeSupabaseUrl && supabaseServiceKey) {
      pushStoreToSupabase(
        safeSupabaseUrl,
        supabaseServiceKey,
        { reviews: nextReviews },
        savedPublicReviewDb
      ).catch(() => {});
    }
    res.status(201).json({ ok: true });
  });

  // --- INTEGRATIONS CONFIG STATUS & UPDATE ---
  app.get(
    '/api/integrations/status',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({
        env: getEnvDiagnostics(),
        config: readIntegrationConfig(),
      });
    }
  );

  app.put(
    '/api/integrations/config',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    (req: AuthenticatedRequest, res: Response) => {
      const rawSupabaseUrl =
        req.body?.supabaseUrl !== undefined ? String(req.body.supabaseUrl).trim() : undefined;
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
        req.body?.r2AccountId !== undefined ? String(req.body.r2AccountId).trim() : undefined;
      if (rawR2AccountId && !validateR2AccountId(rawR2AccountId)) {
        res.status(400).json({
          error: 'Cloudflare Account ID hanya boleh berisi huruf/angka/tanda hubung (8-64 karakter).',
        });
        return;
      }

      const rawR2Bucket =
        req.body?.r2BucketName !== undefined ? String(req.body.r2BucketName).trim().toLowerCase() : undefined;
      if (rawR2Bucket && !validateR2BucketName(rawR2Bucket)) {
        res.status(400).json({
          error: 'Nama R2 Bucket harus huruf kecil, angka, atau tanda hubung (3-63 karakter).',
        });
        return;
      }

      const rawR2Domain =
        req.body?.r2PublicDomain !== undefined ? String(req.body.r2PublicDomain).trim() : undefined;
      if (rawR2Domain && !validateSafeHttpsUrl(rawR2Domain)) {
        res.status(400).json({
          error: 'R2 Public Domain harus berupa URL HTTPS publik yang valid (contoh: https://pub-xxx.r2.dev).',
        });
        return;
      }

      const updated = writeIntegrationConfig({
        supabaseUrl: rawSupabaseUrl,
        supabaseAnonKey:
          req.body?.supabaseAnonKey !== undefined
            ? String(req.body.supabaseAnonKey).trim()
            : undefined,
        supabaseSyncEnabled:
          req.body?.supabaseSyncEnabled !== undefined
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
      });

      res.json({
        ok: true,
        config: updated,
        env: getEnvDiagnostics(),
      });
    }
  );

  // --- FONNTE WHATSAPP SERVER PROXY ROUTES ---
  app.post(
    '/api/fonnte/test',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (_req: AuthenticatedRequest, res: Response) => {
      const result = await testFonnteServerDevice();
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

      const result = await sendFonnteServerMessage(targetPhone, message);
      res.status(result.status ? 200 : 400).json(result);
    }
  );

  // --- CLOUDFLARE R2 STORAGE TEST & UPLOAD ---
  app.post(
    '/api/r2/test',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const currentCfg = readIntegrationConfig();
      const rawAccountId = String(req.body?.r2AccountId || currentCfg.r2AccountId || '').trim();
      const rawBucket = String(req.body?.r2BucketName || currentCfg.r2BucketName || '').trim().toLowerCase();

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

      const contentType = String(req.body?.contentType || '').trim().toLowerCase();
      const ext = getAllowedMimeExtension(contentType);
      if (!ext) {
        res.status(400).json({
          error: 'Format file tidak didukung. Gunakan JPG, PNG, WebP, GIF, atau SVG.',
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
      if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
        res.status(400).json({
          error: 'Ukuran file gambar tidak valid atau melebihi batas 8 MB.',
        });
        return;
      }

      const fileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const objectKey = `${folder}/${fileName}`;

      const cfg = readIntegrationConfig();
      const accountId = validateR2AccountId(cfg.r2AccountId);
      const bucketName = validateR2BucketName(cfg.r2BucketName);
      const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
      const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

      if (accountId && bucketName && accessKeyId && secretAccessKey) {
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

          if (uploadRes.ok) {
            const url = buildPublicMediaUrl(cfg.r2PublicDomain, objectKey);
            res.status(201).json({
              ok: true,
              url,
              key: objectKey,
              storage: 'cloudflare_r2',
            });
            return;
          }
          console.error('R2 upload failed with status', uploadRes.status);
        } catch (err) {
          console.error('R2 upload error, falling back to local storage:', err);
        }
      }

      // Fallback: confined local server storage
      const targetPath = resolveSafeUploadPath(folder, fileName);
      if (!targetPath) {
        res.status(400).json({ error: 'Path penyimpanan file tidak valid.' });
        return;
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, buffer);

      res.status(201).json({
        ok: true,
        url: `/uploads/${folder}/${fileName}`,
        key: objectKey,
        storage: 'local_server',
      });
    }
  );

  app.get('/api/media/r2/:folder/:filename', async (req: Request, res: Response) => {
    const folder = sanitizeFolder(req.params.folder);
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]{4,120}$/.test(filename) || filename.includes('..')) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }

    const cfg = readIntegrationConfig();
    const accountId = validateR2AccountId(cfg.r2AccountId);
    const bucketName = validateR2BucketName(cfg.r2BucketName);
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';

    if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
      res.status(404).json({ error: 'Media R2 belum dikonfigurasi.' });
      return;
    }

    try {
      const result = await executeR2Request({
        method: 'GET',
        accountId,
        bucketName,
        objectKey: `${folder}/${filename}`,
        accessKeyId,
        secretAccessKey,
      });

      if (!result.ok) {
        res.status(404).json({ error: 'Media tidak ditemukan di R2.' });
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
      res.status(502).json({ error: 'Gagal mengambil media dari R2.' });
    }
  });

  app.get('/uploads/:folder/:filename', (req: Request, res: Response) => {
    const folder = sanitizeFolder(req.params.folder);
    const filename = String(req.params.filename || '');
    const safePath = resolveSafeUploadPath(folder, filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    if (filename.toLowerCase().endsWith('.svg')) {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    }
    res.sendFile(safePath);
  });

  // --- SUPABASE DATABASE PROXY ROUTES ---
  app.post(
    '/api/supabase/test',
    requireAuth,
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const cfg = readIntegrationConfig();
      const rawUrl = String(req.body?.supabaseUrl || cfg.supabaseUrl || '').trim();
      const safeUrl = validateSafeHttpsUrl(rawUrl);
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
      const anonKey = String(req.body?.supabaseAnonKey || cfg.supabaseAnonKey || '').trim();
      const apiKey = serviceKey || anonKey;

      if (!safeUrl || !apiKey) {
        res.status(400).json({
          success: false,
          message: 'Supabase Project URL (HTTPS) dan Anon Key wajib diisi terlebih dahulu.',
        });
        return;
      }

      try {
        const result = await testSupabaseTables(safeUrl, apiKey);
        res.json({
          ...result,
          usingServiceRole: Boolean(serviceKey),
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
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const cfg = readIntegrationConfig();
      const rawUrl = String(req.body?.supabaseUrl || cfg.supabaseUrl || '').trim();
      const safeUrl = validateSafeHttpsUrl(rawUrl);
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

      if (!safeUrl) {
        res.status(400).json({
          success: false,
          message: 'Supabase Project URL (HTTPS) belum dikonfigurasi dengan valid.',
        });
        return;
      }
      if (!serviceKey) {
        res.status(400).json({
          success: false,
          message:
            'SUPABASE_SERVICE_ROLE_KEY belum diatur di Environment / Secrets server. Karena RLS ketat aktif di database, sinkronisasi Push wajib menggunakan Service Role Key di sisi server.',
        });
        return;
      }

      const snapshot = (req.body?.data || readAtelierDb()) as AtelierDbPayload;
      try {
        // Ensure local server db is updated as well before pushing
        writeAtelierDb(snapshot);
        const { counts } = await pushStoreToSupabase(safeUrl, serviceKey, snapshot);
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
    requireRole(['Super Admin', 'Owner']),
    async (req: AuthenticatedRequest, res: Response) => {
      const cfg = readIntegrationConfig();
      const rawUrl = String(req.body?.supabaseUrl || cfg.supabaseUrl || '').trim();
      const safeUrl = validateSafeHttpsUrl(rawUrl);
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

      if (!safeUrl) {
        res.status(400).json({
          success: false,
          message: 'Supabase Project URL (HTTPS) belum dikonfigurasi dengan valid.',
        });
        return;
      }
      if (!serviceKey) {
        res.status(400).json({
          success: false,
          message:
            'SUPABASE_SERVICE_ROLE_KEY belum diatur di Environment / Secrets server. Karena RLS ketat aktif di database, penarikan data sensitif wajib menggunakan Service Role Key di sisi server.',
        });
        return;
      }

      try {
        const pulled = await pullStoreFromSupabase(safeUrl, serviceKey);
        writeAtelierDb(pulled);
        res.json({
          success: true,
          message: 'Data berhasil ditarik dari database Supabase dan disimpan.',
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

  // Frontend middleware / static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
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
