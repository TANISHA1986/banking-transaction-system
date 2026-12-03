/**
 * Client-side session storage helper for BankCore JWT authentication.
 *
 * Security strategy & documented limitations:
 * - Stores only the short-lived JWT, expiry timestamp, and sanitized UserSummaryDto in
 *   `window.sessionStorage` (scoped to the active tab and cleared on tab/browser close;
 *   passwords are never stored).
 * - Limitation: Any browser Web Storage (`sessionStorage` or `localStorage`) is readable by
 *   JavaScript running on the same origin if an XSS flaw existed. For internet-facing
 *   production deployments, deliver tokens via `HttpOnly; Secure; SameSite=Strict` cookies.
 */

export const AUTH_SESSION_STORAGE_KEY = 'bankcore_auth_session';

function getStorage() {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return null;
  }
  return window.sessionStorage;
}

function sanitizeUser(user) {
  if (!user || typeof user !== 'object') {
    return null;
  }
  return {
    id: user.id ?? null,
    username: user.username ?? '',
    fullName: user.fullName ?? '',
    email: user.email ?? '',
    role: user.role ?? '',
    enabled: Boolean(user.enabled),
    customerId: user.customerId ?? null,
    createdAt: user.createdAt ?? null,
  };
}

export function isSessionExpired(expiresAt) {
  if (!expiresAt) {
    return false;
  }
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) {
    return false;
  }
  return parsed <= Date.now();
}

export function clearStoredSession() {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(AUTH_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function readStoredSession() {
  const storage = getStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.token !== 'string' || !parsed.token.trim() || !parsed.user) {
      clearStoredSession();
      return null;
    }
    if (isSessionExpired(parsed.expiresAt)) {
      clearStoredSession();
      return null;
    }
    return {
      token: parsed.token,
      expiresAt: parsed.expiresAt ?? null,
      user: sanitizeUser(parsed.user),
    };
  } catch {
    clearStoredSession();
    return null;
  }
}

export function writeStoredSession(session) {
  const storage = getStorage();
  if (!storage || !session?.token || !session?.user) {
    return null;
  }
  const cleanSession = {
    token: session.token,
    expiresAt: session.expiresAt ?? null,
    user: sanitizeUser(session.user),
  };
  try {
    storage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(cleanSession));
  } catch {
    // Ignore quota/storage errors
  }
  return cleanSession;
}

export function getStoredToken() {
  return readStoredSession()?.token || null;
}

export function getDefaultDashboardPath(role) {
  if (role === 'CUSTOMER') {
    return '/customer/dashboard';
  }
  if (role === 'ADMIN' || role === 'OPERATOR') {
    return '/admin';
  }
  return '/';
}
