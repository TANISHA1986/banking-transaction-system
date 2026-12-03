import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from '../pages/DashboardPage';
import { ToastProvider } from '../context/ToastContext';
import { dashboardApi } from '../api/dashboardApi';
import { ApiClientError } from '../api/client';

vi.mock('../api/dashboardApi', () => ({
  dashboardApi: {
    getSummary: vi.fn(),
  },
}));

vi.mock('../api/transactionsApi', () => ({
  transactionsApi: {
    getTransactionDetails: vi.fn(),
  },
}));

function renderDashboard() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders backend dashboard metrics, INR volumes, recent activity, and top accounts', async () => {
    dashboardApi.getSummary.mockResolvedValue({
      totalCustomers: 5,
      totalAccounts: 7,
      activeAccounts: 5,
      frozenAccounts: 1,
      inactiveAccounts: 1,
      totalTransactions: 19,
      successfulTransactions: 15,
      failedTransactions: 3,
      rejectedTransactions: 1,
      totalDepositAmount: 150000,
      totalWithdrawalAmount: 42000,
      totalTransferAmount: 35000,
      dailyTrends: [
        {
          date: '2026-12-01',
          totalCount: 19,
          successfulCount: 15,
          failedOrRejectedCount: 4,
          depositAmount: 150000,
          withdrawalAmount: 42000,
          transferAmount: 35000,
        },
      ],
      typeDistribution: [
        { transactionType: 'DEPOSIT', count: 8, totalAmount: 150000 },
      ],
      recentTransactions: [
        {
          id: 1,
          transactionId: 'TXN-SEED-001',
          transactionType: 'DEPOSIT',
          amount: 25000,
          sourceAccountNumber: null,
          destinationAccountNumber: 'NG1000000001',
          status: 'SUCCESS',
          threadName: 'txn-worker-1',
          durationMs: 11,
          createdAt: '2026-12-01T09:15:00',
        },
      ],
      recentFailures: [
        {
          id: 2,
          transactionId: 'TXN-FAIL-001',
          status: 'FAILED',
          errorCategory: 'INSUFFICIENT_BALANCE',
          failureReason: 'Insufficient balance in account',
          amount: 95000,
          failedAt: '2026-12-01T09:20:00',
        },
      ],
      topActiveAccounts: [
        {
          accountId: 1,
          accountNumber: 'NG1000000001',
          accountType: 'SAVINGS',
          customerName: 'Aarav Sharma',
          currentBalance: 45000,
          totalTransactions: 12,
          totalMonetaryVolume: 185000,
        },
      ],
    });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('BankCore Executive Overview')).toBeInTheDocument();
      expect(screen.getAllByText('₹1,50,000.00').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('TXN-SEED-001')).toBeInTheDocument();
      expect(screen.getByText('TXN-FAIL-001')).toBeInTheDocument();
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
    });
  });

  it('displays explicit error state and allows retry when backend API fails', async () => {
    dashboardApi.getSummary
      .mockRejectedValueOnce(
        new ApiClientError({
          message: 'Unable to reach the banking backend at http://localhost:8080.',
          isNetworkError: true,
        })
      )
      .mockResolvedValueOnce({
        totalCustomers: 0,
        totalAccounts: 0,
        activeAccounts: 0,
        frozenAccounts: 0,
        inactiveAccounts: 0,
        totalTransactions: 0,
        successfulTransactions: 0,
        failedTransactions: 0,
        rejectedTransactions: 0,
        totalDepositAmount: 0,
        totalWithdrawalAmount: 0,
        totalTransferAmount: 0,
        dailyTrends: [],
        typeDistribution: [],
        recentTransactions: [],
        recentFailures: [],
        topActiveAccounts: [],
      });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(/Unable to fetch dashboard summary/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Retry Request/i }));

    await waitFor(() => {
      expect(screen.getByText(/No banking records in database yet/i)).toBeInTheDocument();
    });
  });
});
