import { AuthUser } from '../types/mua';

/**
 * In-memory Auth Session Manager (zero browser localStorage/sessionStorage).
 * Cross-refresh persistence is handled strictly via HttpOnly server cookie + /api/auth/me.
 */
let currentAuthToken: string | null = null;
let currentAuthUser: AuthUser | null = null;
let inFlightRestore: Promise<AuthUser | null> | null = null;
let hasAttemptedRestore = false;

const ACTIVE_TENANT_KEY = 'aura_active_tenant_id';

function readStoredActiveTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(ACTIVE_TENANT_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredActiveTenantId(tenantId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (tenantId && tenantId.trim()) {
      window.sessionStorage.setItem(ACTIVE_TENANT_KEY, tenantId.trim());
    } else {
      window.sessionStorage.removeItem(ACTIVE_TENANT_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

let currentActiveTenantId: string | null = readStoredActiveTenantId();

const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

export function getAuthToken(): string | null {
  return currentAuthToken;
}

export function getAuthUser(): AuthUser | null {
  return currentAuthUser;
}

export function hasCompletedAuthRestore(): boolean {
  return hasAttemptedRestore;
}

export function getActiveTenantId(): string | null {
  return currentActiveTenantId;
}

export function setActiveTenantId(tenantId: string | null): void {
  const cleaned = tenantId && tenantId.trim() ? tenantId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') : null;
  currentActiveTenantId = cleaned;
  writeStoredActiveTenantId(cleaned);
  notifyListeners();
}

export function getUrlTenantSlug(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('tenant');
    if (!raw) return null;
    const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    return cleaned || null;
  } catch {
    return null;
  }
}

export function buildTenantHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const urlSlug = getUrlTenantSlug();
  if (urlSlug) {
    headers['X-Tenant-Slug'] = urlSlug;
  }
  if (currentActiveTenantId) {
    headers['X-Tenant-Id'] = currentActiveTenantId;
  }
  return headers;
}

export function setAuthSession(token: string | null, user: AuthUser | null): void {
  currentAuthToken = token && token.trim() ? token : null;
  currentAuthUser = user;
  if (user && user.role !== 'Super Admin') {
    currentActiveTenantId = null;
    writeStoredActiveTenantId(null);
  }
  hasAttemptedRestore = true;
  notifyListeners();
}

export function updateAuthUser(user: AuthUser | null): void {
  currentAuthUser = user;
  notifyListeners();
}

export function clearAuthSession(): void {
  currentAuthToken = null;
  currentAuthUser = null;
  currentActiveTenantId = null;
  writeStoredActiveTenantId(null);
  hasAttemptedRestore = true;
  notifyListeners();
}

export function subscribeAuthSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Build standard authenticated headers (Bearer token in JS memory + CSRF custom header + tenant context)
 */
export function buildAuthHeaders(extra?: Record<string, string>, explicitToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...buildTenantHeaders(),
    ...(extra || {}),
  };
  const token = explicitToken ?? currentAuthToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

/**
 * Restores the authenticated user session from the server's HttpOnly session cookie on page load/refresh.
 */
export async function restoreAuthSession(force = false): Promise<AuthUser | null> {
  if (typeof window === 'undefined') return null;
  if (hasAttemptedRestore && !force && !inFlightRestore) {
    return currentAuthUser;
  }
  if (inFlightRestore && !force) {
    return inFlightRestore;
  }

  const run = (async () => {
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) {
        currentAuthToken = null;
        currentAuthUser = null;
        hasAttemptedRestore = true;
        notifyListeners();
        return null;
      }
      const data = await res.json();
      if (data?.user) {
        currentAuthUser = data.user as AuthUser;
        if (currentAuthUser.role !== 'Super Admin') {
          currentActiveTenantId = null;
          writeStoredActiveTenantId(null);
        }
        if (typeof data.token === 'string' && data.token.trim()) {
          currentAuthToken = data.token;
        }
        hasAttemptedRestore = true;
        notifyListeners();
        return currentAuthUser;
      }
      currentAuthToken = null;
      currentAuthUser = null;
      hasAttemptedRestore = true;
      notifyListeners();
      return null;
    } catch {
      hasAttemptedRestore = true;
      return currentAuthUser;
    } finally {
      inFlightRestore = null;
    }
  })();

  inFlightRestore = run;
  return run;
}
