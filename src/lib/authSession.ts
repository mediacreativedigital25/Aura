import { AuthUser } from '../types/mua';

/**
 * In-memory Auth Session Manager (zero browser localStorage/sessionStorage).
 * Cross-refresh persistence is handled strictly via HttpOnly server cookie + /api/auth/me.
 */
let currentAuthToken: string | null = null;
let currentAuthUser: AuthUser | null = null;
let inFlightRestore: Promise<AuthUser | null> | null = null;
let hasAttemptedRestore = false;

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

export function setAuthSession(token: string | null, user: AuthUser | null): void {
  currentAuthToken = token && token.trim() ? token : null;
  currentAuthUser = user;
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
 * Build standard authenticated headers (Bearer token in JS memory + CSRF custom header for cookie auth)
 */
export function buildAuthHeaders(extra?: Record<string, string>, explicitToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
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
