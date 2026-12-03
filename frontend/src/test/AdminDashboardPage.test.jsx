import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { NAVIGATION_GROUPS } from '../components/layout/navigation';
import { ToastProvider } from '../context/ToastContext';
import { dashboardApi } from '../api/dashboardApi';
import { customersApi } from '../api/customersApi';
import { systemApi } from '../api/systemApi';

vi.mock('../api/dashboardApi', () => ({
  dashboardApi: { getSummary: vi.fn() },
}));

vi.mock('../api/customersApi', () => ({
  customersApi: {
    getCustomersPaged: vi.fn(),
    getAllCustomers: vi.fn(),
  },
}));

vi.mock('../api/systemApi', () => ({
  systemApi: { getMetrics: vi.fn() },
}));

describe('AdminDashboardPage & Admin Navigation (Workflows 7 & 8)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('verifies admin dashboard KPIs from real backend summary and renders security transparency notice', async () => {
    dashboardApi.getSummary.mockResolvedValue({
      totalCustomers: 12,
      totalAccounts: 18,
      activeAccounts: 15,
      frozenAccounts: 2,
      inactiveAccounts: 1,
      totalTransactions: 140,
      successfulTransactions: 125,
      failedTransactions: 10,
      rejectedTransactions: 5,
      totalDepositAmount: 850000,
      totalWithdrawalAmount: 210000,
      totalTransferAmount: 195000,
      dailyTrends: [],
      typeDistribution: [],
      recentTransactions: [],
      recentFailures: [],
      topActiveAccounts: [],
    });

    customersApi.getCustomersPaged.mockResolvedValue({
      content: [{ id: 1, fullName: 'Aarav Sharma', email: 'aarav@example.com', phone: '9876543210' }],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    systemApi.getMetrics.mockResolvedValue({
      applicationName: 'BankCore',
      status: 'UP',
      javaVersion: '23.0.2',
      timestamp: '2026-12-01T11:55:00',
      workerPool: {
        running: true,
        corePoolSize: 5,
        maxPoolSize: 20,
        currentPoolSize: 5,
        activeThreads: 1,
        queuedTasks: 0,
        remainingQueueCapacity: 500,
        queueCapacity: 500,
        completedTasks: 88,
        rejectedTasks: 0,
      },
      connectionPool: {
        poolName: 'BankingHikariPool',
        activeConnections: 1,
        idleConnections: 9,
        totalConnections: 10,
        awaitingThreads: 0,
        maxPoolSize: 30,
      },
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin" element={<AdminDashboardPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'BankCore Admin Dashboard' })).toBeInTheDocument();
      expect(screen.getByText('₹8,50,000.00')).toBeInTheDocument();
      expect(screen.getAllByText(/125/).length).toBeGreaterThanOrEqual(2);
      expect(
        screen.getByText(/Backend Spring Security, JWT authentication, and server-side RBAC/i)
      ).toBeInTheDocument();
    });

    // Switch to Customer Administration tab
    fireEvent.click(screen.getByRole('tab', { name: /Customer Administration/i }));
    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
    });

    // Switch to System Monitoring tab
    fireEvent.click(screen.getByRole('tab', { name: /System Monitoring/i }));
    await waitFor(() => {
      expect(screen.getByText('BankingHikariPool')).toBeInTheDocument();
      expect(screen.getByText('88')).toBeInTheDocument();
    });
  });

  it('includes all required Administration navigation routes', () => {
    const adminGroup = NAVIGATION_GROUPS.find((g) => g.groupLabel === 'Administration');
    expect(adminGroup).toBeDefined();
    const labels = adminGroup.items.map((i) => i.label);
    expect(labels).toEqual([
      'Admin Dashboard',
      'Customer Management',
      'Account Management',
      'Transaction Management',
      'Failed Transactions',
      'Reports & Analytics',
      'System Monitoring',
      'Settings',
    ]);
  });
});
