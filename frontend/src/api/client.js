import axios from 'axios';
import { clearStoredSession, getStoredToken } from '../utils/authSession';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:8080';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

const PUBLIC_AUTH_PATHS = ['/api/auth/login', '/api/auth/customer/signup'];
const LOGOUT_PATH = '/api/auth/logout';

const unauthorizedListeners = new Set();

export function registerUnauthorizedHandler(handler) {
  if (typeof handler !== 'function') {
    return () => {};
  }
  unauthorizedListeners.add(handler);
  return () => {
    unauthorizedListeners.delete(handler);
  };
}

function extractRequestPath(url = '') {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  }
  return url.split('?')[0];
}

function isPublicAuthPath(url) {
  const path = extractRequestPath(url);
  return PUBLIC_AUTH_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function isLogoutPath(url) {
  const path = extractRequestPath(url);
  return path === LOGOUT_PATH || path.startsWith(`${LOGOUT_PATH}/`);
}

export class ApiClientError extends Error {
  constructor({
    message,
    status = null,
    error = 'API Error',
    path = '',
    validationErrors = null,
    isNetworkError = false,
  }) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.error = error;
    this.path = path;
    this.validationErrors = validationErrors;
    this.isNetworkError = isNetworkError;
  }
}

export function normalizeApiError(err) {
  if (err instanceof ApiClientError) {
    return err;
  }

  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return new ApiClientError({
        message:
          err.code === 'ECONNABORTED'
            ? 'The backend request timed out. Please verify the Spring Boot server is responsive.'
            : `Unable to reach the banking backend at ${API_BASE_URL}. Confirm the Spring Boot service is running on port 8080.`,
        error: 'Network Unavailable',
        isNetworkError: true,
      });
    }

    const { status, data } = err.response;
    const payload = typeof data === 'object' && data !== null ? data : {};
    return new ApiClientError({
      message:
        payload.message ||
        `Request failed with HTTP ${status}${payload.error ? ` (${payload.error})` : ''}.`,
      status,
      error: payload.error || 'Request Failed',
      path: payload.path || err.config?.url || '',
      validationErrors: payload.validationErrors || null,
      isNetworkError: false,
    });
  }

  return new ApiClientError({
    message: err?.message || 'An unexpected application error occurred.',
  });
}

apiClient.interceptors.request.use(
  (config) => {
    if (config?._skipAuth || isPublicAuthPath(config?.url)) {
      return config;
    }
    const token = getStoredToken();
    if (token) {
      config.headers = config.headers || {};
      if (!config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      config._hadAuthHeader = true;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = normalizeApiError(error);
    const config = error?.config || {};
    const status = error?.response?.status;

    if (
      status === 401 &&
      !isPublicAuthPath(config.url) &&
      !isLogoutPath(config.url) &&
      (config._hadAuthHeader || Boolean(getStoredToken()))
    ) {
      const hadActiveToken = Boolean(getStoredToken());
      clearStoredSession();
      // Only notify once per active token transition to prevent duplicate 401 redirect loops
      if (hadActiveToken) {
        unauthorizedListeners.forEach((listener) => {
          try {
            listener(normalized);
          } catch {
            // Isolate listener errors from API rejection propagation
          }
        });
      }
    }

    return Promise.reject(normalized);
  }
);
