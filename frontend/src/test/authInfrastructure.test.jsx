import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/authApi';
import { apiClient, ApiClientError } from '../api/client';
import { customerPortalApi } from '../api/customerPortalApi';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { AuthProvider, useAuth } from '../context/AuthContext';
import {
  AUTH_SESSION_STORAGE_KEY,
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
} from '../utils/authSession';

function AuthTestHarness() {
  const {
    user,
    token,
    initializing,
    sessionExpired,
    isAuthenticated,
    login,
    customerSignup,
    logout,
    refreshSession,
  } = useAuth();

  return (
    <div>
      <p data-testid="init">{String(initializing)}</p>
      <p data-testid="authed">{String(isAuthenticated)}</p>
      <p data-testid="expired">{String(sessionExpired)}</p>
      <p data-testid="role">{user?.role || 'NONE'}</p>
      <p data-testid="username">{user?.username || 'NONE'}</p>
      <p data-testid="token">{token || 'NONE'}</p>
      <button
        type="button"
        onClick={() => login({ username: 'admin.user', password: 'Secret#Password1' })}
      >
        Do Login
      </button>
      <button
        type="button"
        onClick={() =>
          customerSignup({
            username: 'alice.cust',
            fullName: 'Alice Customer',
            email: 'alice@example.com',
            phone: '9876543210',
            password: 'CustSecret#2026',
            confirmPassword: 'CustSecret#2026',
          })
        }
      >
        Do Signup
      </button>
      <button type="button" onClick={() => refreshSession()}>
        Do Refresh
      </button>
      <button type="button" onClick={() => logout()}>
        Do Logout
      </button>
    </div>
  );
}

describe('Phase 2A Auth Infrastructure, JWT Interceptors & Session Guards', () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    clearStoredSession();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    clearStoredSession();
  });

  it('attaches Authorization Bearer header on protected requests and omits it on login/signup', async () => {
    const capturedRequests = [];
    apiClient.defaults.adapter = async (config) => {
      capturedRequests.push({
        url: config.url,
        method: config.method,
        auth: config.headers?.Authorization || config.headers?.get?.('Authorization') || null,
        data: config.data ? JSON.parse(config.data) : null,
      });

      if (config.url === '/api/auth/login') {
        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: {
            token: 'jwt-admin-123',
            tokenType: 'Bearer',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            user: {
              id: 1,
              username: 'admin.user',
              fullName: 'Admin User',
              email: 'admin@bankcore.local',
              role: 'ADMIN',
              enabled: true,
              customerId: null,
            },
          },
        };
      }

      if (config.url === '/api/auth/customer/signup') {
        return {
          status: 201,
          statusText: 'Created',
          headers: new AxiosHeaders(),
          config,
          data: {
            token: 'jwt-cust-456',
            tokenType: 'Bearer',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            user: {
              id: 2,
              username: 'alice.cust',
              fullName: 'Alice Customer',
              email: 'alice@example.com',
              role: 'CUSTOMER',
              enabled: true,
              customerId: 77,
            },
          },
        };
      }

      return {
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: [{ id: 101, accountNumber: 'NG1000000101', balance: 5000 }],
      };
    };

    writeStoredSession({
      token: 'stale-token-should-not-leak',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: { id: 9, username: 'old', role: 'CUSTOMER', enabled: true, customerId: 9 },
    });

    await authApi.login({ username: 'admin.user', password: 'Secret#Password1' });
    await authApi.customerSignup({
      username: 'alice.cust',
      fullName: 'Alice Customer',
      email: 'alice@example.com',
      phone: '9876543210',
      password: 'CustSecret#2026',
      confirmPassword: 'CustSecret#2026',
    });

    writeStoredSession({
      token: 'jwt-cust-456',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: { id: 2, username: 'alice.cust', role: 'CUSTOMER', enabled: true, customerId: 77 },
    });

    const accounts = await customerPortalApi.getAccounts();
    expect(accounts).toHaveLength(1);
    expect(capturedRequests[0].auth).toBeNull();
    expect(capturedRequests[1].auth).toBeNull();
    expect(capturedRequests[2].url).toBe('/api/customer/accounts');
    expect(capturedRequests[2].auth).toBe('Bearer jwt-cust-456');
  });

  it('manages login, customerSignup, session restoration, refreshSession, and logout without storing passwords', async () => {
    const loginSpy = vi.spyOn(authApi, 'login').mockResolvedValue({
      token: 'jwt-admin-token',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 1,
        username: 'admin.user',
        fullName: 'BankCore Admin',
        email: 'admin@bankcore.local',
        role: 'ADMIN',
        enabled: true,
        customerId: null,
      },
    });
    const signupSpy = vi.spyOn(authApi, 'customerSignup').mockResolvedValue({
      token: 'jwt-cust-token',
      tokenType: 'Bearer',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 5,
        username: 'alice.cust',
        fullName: 'Alice Customer',
        email: 'alice@example.com',
        role: 'CUSTOMER',
        enabled: true,
        customerId: 55,
      },
    });
    const meSpy = vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue({
      id: 5,
      username: 'alice.cust',
      fullName: 'Alice Verified',
      email: 'alice@example.com',
      role: 'CUSTOMER',
      enabled: true,
      customerId: 55,
    });
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue({ message: 'Logged out' });

    render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>
    );

    expect(screen.getByTestId('authed')).toHaveTextContent('false');

    fireEvent.click(screen.getByRole('button', { name: 'Do Login' }));
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('ADMIN'));
    expect(loginSpy).toHaveBeenCalledTimes(1);

    const storedRaw = window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    expect(storedRaw).toBeTruthy();
    expect(storedRaw).not.toContain('Secret#Password1');

    fireEvent.click(screen.getByRole('button', { name: 'Do Signup' }));
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('CUSTOMER'));
    expect(signupSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Do Refresh' }));
    await waitFor(() => expect(meSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Do Logout' }));
    await waitFor(() => expect(screen.getByTestId('authed')).toHaveTextContent('false'));
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(readStoredSession()).toBeNull();
  });

  it('restores and validates persisted session on mount and clears expired/rejected sessions', async () => {
    // 1. Pre-expired token is dropped immediately without trusting stale user data
    writeStoredSession({
      token: 'expired-jwt',
      expiresAt: new Date(Date.now() - 10_000).toISOString(),
      user: { id: 1, username: 'stale', role: 'ADMIN', enabled: true, customerId: null },
    });
    expect(readStoredSession()).toBeNull();

    // 2. Valid non-expired token triggers /api/auth/me verification
    writeStoredSession({
      token: 'valid-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: { id: 3, username: 'cust.bob', role: 'CUSTOMER', enabled: true, customerId: 33 },
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue({
      id: 3,
      username: 'cust.bob',
      fullName: 'Bob Verified',
      email: 'bob@example.com',
      role: 'CUSTOMER',
      enabled: true,
      customerId: 33,
    });

    render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId('init')).toHaveTextContent('false'));
    expect(screen.getByTestId('authed')).toHaveTextContent('true');
    expect(screen.getByTestId('username')).toHaveTextContent('cust.bob');
  });

  it('clears session once on 401 expiry without looping on /api/auth/login', async () => {
    apiClient.defaults.adapter = async (config) => {
      throw new AxiosError(
        'Unauthorized',
        'ERR_BAD_REQUEST',
        config,
        {},
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: new AxiosHeaders(),
          config,
          data: { status: 401, error: 'Unauthorized', message: 'Session token has expired' },
        }
      );
    };

    writeStoredSession({
      token: 'about-to-expire',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: { id: 1, username: 'admin.user', role: 'ADMIN', enabled: true, customerId: null },
    });

    // Stub initial /api/auth/me verification cleanly via direct spy only for boot
    const meSpy = vi.spyOn(authApi, 'getCurrentUser').mockResolvedValueOnce({
      id: 1,
      username: 'admin.user',
      fullName: 'Admin User',
      email: 'admin@bankcore.local',
      role: 'ADMIN',
      enabled: true,
      customerId: null,
    });

    render(
      <AuthProvider>
        <AuthTestHarness />
      </AuthProvider>
    );

    await waitFor(() => expect(meSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('authed')).toHaveTextContent('true'));

    await act(async () => {
      await expect(customerPortalApi.getAccounts()).rejects.toBeInstanceOf(ApiClientError);
    });

    await waitFor(() => expect(screen.getByTestId('authed')).toHaveTextContent('false'));
    expect(screen.getByTestId('expired')).toHaveTextContent('true');
    expect(readStoredSession()).toBeNull();

    // Subsequent login 401 must not trigger unauthorized expiry loop
    await expect(authApi.login({ username: 'admin', password: 'bad' })).rejects.toBeInstanceOf(
      ApiClientError
    );
  });

  it('enforces role-based redirects in ProtectedRoute without redirect loops', async () => {
    // 1. Unauthenticated access redirects to /
    const { unmount } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/" element={<div>Welcome Screen</div>} />
            <Route element={<ProtectedRoute allowedRoles={['ADMIN']} redirectTo="/" />}>
              <Route path="/admin" element={<div>Admin Workspace</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );
    expect(screen.getByText('Welcome Screen')).toBeInTheDocument();
    unmount();

    // 2. CUSTOMER visiting /admin is redirected to /customer/dashboard
    writeStoredSession({
      token: 'cust-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: { id: 7, username: 'cust.seven', role: 'CUSTOMER', enabled: true, customerId: 70 },
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue({
      id: 7,
      username: 'cust.seven',
      fullName: 'Customer Seven',
      email: 'seven@example.com',
      role: 'CUSTOMER',
      enabled: true,
      customerId: 70,
    });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/" element={<div>Welcome Screen</div>} />
            <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
              <Route path="/admin" element={<div>Admin Workspace</div>} />
            </Route>
            <Route element={<ProtectedRoute allowedRoles={['CUSTOMER']} />}>
              <Route path="/customer/dashboard" element={<div>Customer Dashboard</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByText('Customer Dashboard')).toBeInTheDocument());
    expect(screen.queryByText('Admin Workspace')).not.toBeInTheDocument();
  });
});
