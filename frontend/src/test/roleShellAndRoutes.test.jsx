import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/authApi';
import { systemApi } from '../api/systemApi';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { AppShell } from '../components/layout/AppShell';
import { Sidebar } from '../components/layout/Sidebar';
import { Topbar } from '../components/layout/Topbar';
import {
  CUSTOMER_NAVIGATION_GROUPS,
  NAVIGATION_GROUPS,
  getNavigationGroupsForRole,
} from '../components/layout/navigation';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import {
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
} from '../utils/authSession';

describe('Phase 2C Role-Aware Navigation, Topbar Identity/Sign-Out & Protected Routes', () => {
  beforeEach(() => {
    clearStoredSession();
    vi.restoreAllMocks();
    vi.spyOn(systemApi, 'getHealth').mockResolvedValue({
      status: 'UP',
      application: 'BankCore',
    });
  });

  afterEach(() => {
    clearStoredSession();
  });

  it('defines separate ADMIN/OPERATOR and CUSTOMER navigation groups in navigation.js', () => {
    const adminGroups = getNavigationGroupsForRole('ADMIN');
    const opGroups = getNavigationGroupsForRole('OPERATOR');
    const customerGroups = getNavigationGroupsForRole('CUSTOMER');

    expect(adminGroups).toEqual(NAVIGATION_GROUPS);
    expect(opGroups).toEqual(NAVIGATION_GROUPS);
    expect(customerGroups).toEqual(CUSTOMER_NAVIGATION_GROUPS);

    const execDash = NAVIGATION_GROUPS.flatMap((g) => g.items).find(
      (item) => item.label === 'Executive Dashboard'
    );
    expect(execDash?.path).toBe('/dashboard');

    const custPaths = CUSTOMER_NAVIGATION_GROUPS.flatMap((g) => g.items).map((i) => i.path);
    expect(custPaths).toEqual([
      '/customer/dashboard',
      '/customer/accounts',
      '/customer/payments',
      '/customer/transactions',
      '/customer/profile',
    ]);
  });

  it('renders role-specific Sidebar links for ADMIN and hides Admin links for CUSTOMER', async () => {
    writeStoredSession({
      token: 'admin-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 1,
        username: 'admin.user',
        fullName: 'Vikram Mehta',
        email: 'vikram@bankcore.local',
        role: 'ADMIN',
        enabled: true,
        customerId: null,
      },
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValueOnce({
      id: 1,
      username: 'admin.user',
      fullName: 'Vikram Mehta',
      email: 'vikram@bankcore.local',
      role: 'ADMIN',
      enabled: true,
      customerId: null,
    });

    const { unmount } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Sidebar
            collapsed={false}
            onToggleCollapse={vi.fn()}
            mobileOpen={false}
            onCloseMobile={vi.fn()}
          />
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByText('Admin Dashboard')).toBeInTheDocument());
    expect(screen.getByText('Customer Management')).toBeInTheDocument();
    expect(screen.getByText('System Monitoring')).toBeInTheDocument();
    expect(screen.queryByText('Customer Banking')).not.toBeInTheDocument();
    unmount();

    // Now render as CUSTOMER
    writeStoredSession({
      token: 'cust-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 10,
        username: 'alice.cust',
        fullName: 'Alice Customer',
        email: 'alice@example.com',
        role: 'CUSTOMER',
        enabled: true,
        customerId: 77,
      },
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValueOnce({
      id: 10,
      username: 'alice.cust',
      fullName: 'Alice Customer',
      email: 'alice@example.com',
      role: 'CUSTOMER',
      enabled: true,
      customerId: 77,
    });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/customer/dashboard']}>
          <Sidebar
            collapsed={false}
            onToggleCollapse={vi.fn()}
            mobileOpen={false}
            onCloseMobile={vi.fn()}
          />
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByText('Customer Dashboard')).toBeInTheDocument());
    expect(screen.getByText('My Accounts')).toBeInTheDocument();
    expect(screen.getByText('Payments & Transfers')).toBeInTheDocument();
    expect(screen.queryByText('Admin Dashboard')).not.toBeInTheDocument();
    expect(screen.queryByText('System Monitoring')).not.toBeInTheDocument();
    expect(screen.queryByText('Reports & Analytics')).not.toBeInTheDocument();
  });

  it('displays user full name and role in Topbar, preserves health status, and signs out cleanly to /', async () => {
    writeStoredSession({
      token: 'admin-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 1,
        username: 'bankcore.admin',
        fullName: 'Tanisha Kapoor',
        email: 'tanisha@bankcore.local',
        role: 'ADMIN',
        enabled: true,
        customerId: null,
      },
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue({
      id: 1,
      username: 'bankcore.admin',
      fullName: 'Tanisha Kapoor',
      email: 'tanisha@bankcore.local',
      role: 'ADMIN',
      enabled: true,
      customerId: null,
    });
    const logoutSpy = vi.spyOn(authApi, 'logout').mockResolvedValue({ message: 'Logged out' });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/" element={<div>Welcome Landing</div>} />
            <Route
              path="/admin"
              element={
                <Topbar
                  onOpenMobileMenu={vi.fn()}
                  healthStatus={{ checking: false, status: 'UP', application: 'BankCore' }}
                  alertCount={2}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByText('Tanisha Kapoor')).toBeInTheDocument());
    expect(screen.getByText('ADMIN')).toBeInTheDocument();
    expect(screen.getByText('API Connected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sign out/i }));

    await waitFor(() => expect(screen.getByText('Welcome Landing')).toBeInTheDocument());
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(readStoredSession()).toBeNull();
  });

  it('enforces role-separated routes inside AppShell and redirects unauthorized roles safely', async () => {
    // 1. Unauthenticated /admin redirects to /admin/login
    const { unmount } = render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/admin']}>
            <Routes>
              <Route path="/admin/login" element={<div>Admin Login Screen</div>} />
              <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'OPERATOR']} redirectTo="/admin/login" />}>
                <Route element={<AppShell />}>
                  <Route path="/admin" element={<div>Admin Workspace</div>} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );
    expect(screen.getByText('Admin Login Screen')).toBeInTheDocument();
    unmount();

    // 2. CUSTOMER visiting /customers is redirected to /customer/dashboard (with Customer Sidebar)
    writeStoredSession({
      token: 'cust-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 25,
        username: 'rohan.cust',
        fullName: 'Rohan Desai',
        email: 'rohan@example.com',
        role: 'CUSTOMER',
        enabled: true,
        customerId: 91,
      },
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValueOnce({
      id: 25,
      username: 'rohan.cust',
      fullName: 'Rohan Desai',
      email: 'rohan@example.com',
      role: 'CUSTOMER',
      enabled: true,
      customerId: 91,
    });

    const custRender = render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/customers']}>
            <Routes>
              <Route path="/admin/login" element={<div>Admin Login Screen</div>} />
              <Route path="/customer/login" element={<div>Customer Login Screen</div>} />
              <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'OPERATOR']} redirectTo="/admin/login" />}>
                <Route element={<AppShell />}>
                  <Route path="/admin" element={<div>Admin Workspace</div>} />
                  <Route path="/customers" element={<div>Customers Admin Table</div>} />
                </Route>
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['CUSTOMER']} redirectTo="/customer/login" />}>
                <Route element={<AppShell />}>
                  <Route path="/customer/dashboard" element={<div>Customer Home Shell</div>} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText('Customer Home Shell')).toBeInTheDocument());
    expect(screen.queryByText('Customers Admin Table')).not.toBeInTheDocument();
    expect(screen.getByText('Rohan Desai')).toBeInTheDocument();
    custRender.unmount();

    // 3. ADMIN visiting /customer/dashboard is redirected to /admin
    writeStoredSession({
      token: 'admin-jwt',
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
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValueOnce({
      id: 1,
      username: 'admin.user',
      fullName: 'Admin User',
      email: 'admin@bankcore.local',
      role: 'ADMIN',
      enabled: true,
      customerId: null,
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={['/customer/dashboard']}>
            <Routes>
              <Route path="/admin/login" element={<div>Admin Login Screen</div>} />
              <Route path="/customer/login" element={<div>Customer Login Screen</div>} />
              <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'OPERATOR']} redirectTo="/admin/login" />}>
                <Route element={<AppShell />}>
                  <Route path="/admin" element={<div>Admin Workspace</div>} />
                </Route>
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['CUSTOMER']} redirectTo="/customer/login" />}>
                <Route element={<AppShell />}>
                  <Route path="/customer/dashboard" element={<div>Customer Home Shell</div>} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText('Admin Workspace')).toBeInTheDocument());
    expect(screen.queryByText('Customer Home Shell')).not.toBeInTheDocument();
  });

  it('routes CUSTOMER Topbar search and notifications strictly within the customer portal', async () => {
    writeStoredSession({
      token: 'cust-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: {
        id: 25,
        username: 'rohan.cust',
        fullName: 'Rohan Desai',
        email: 'rohan@example.com',
        role: 'CUSTOMER',
        enabled: true,
        customerId: 91,
      },
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValueOnce({
      id: 25,
      username: 'rohan.cust',
      fullName: 'Rohan Desai',
      email: 'rohan@example.com',
      role: 'CUSTOMER',
      enabled: true,
      customerId: 91,
    });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/customer/dashboard']}>
          <Topbar
            onOpenMobileMenu={vi.fn()}
            healthStatus={{ checking: false, status: 'UP', application: 'BankCore' }}
            alertCount={0}
          />
          <Routes>
            <Route path="/customer/dashboard" element={<div>Customer Home</div>} />
            <Route path="/customer/transactions" element={<div>Customer Ledger Target</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByText('Rohan Desai')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Operational notifications/i }));
    expect(screen.getByText('Customer Ledger Status')).toBeInTheDocument();
    expect(screen.queryByText(/Failed & Rejected Ledger Events/i)).not.toBeInTheDocument();

    const searchInput = screen.getByLabelText('Global transaction search');
    fireEvent.change(searchInput, { target: { value: 'TXN-88' } });
    fireEvent.submit(searchInput.closest('form'));

    await waitFor(() =>
      expect(screen.getByText('Customer Ledger Target')).toBeInTheDocument()
    );
  });
});
