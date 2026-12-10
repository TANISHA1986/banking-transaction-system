import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { accountRequestsApi } from '../api/accountRequestsApi';
import { customersApi } from '../api/customersApi';
import { dashboardApi } from '../api/dashboardApi';
import { reportsApi } from '../api/reportsApi';
import { transactionsApi } from '../api/transactionsApi';
import { ToastProvider } from '../context/ToastContext';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { ReportsAnalyticsPage } from '../pages/ReportsAnalyticsPage';

vi.mock('../api/dashboardApi', () => ({
  dashboardApi: { getSummary: vi.fn() },
}));

vi.mock('../api/transactionsApi', () => ({
  transactionsApi: {
    searchFailedTransactions: vi.fn(),
  },
}));

vi.mock('../api/accountRequestsApi', () => ({
  accountRequestsApi: {
    getRequests: vi.fn(),
    approveRequest: vi.fn(),
    rejectRequest: vi.fn(),
    retryNotification: vi.fn(),
  },
}));

vi.mock('../api/reportsApi', () => ({
  reportsApi: {
    getTopAccounts: vi.fn(),
    getFailedByReason: vi.fn(),
    getFailedByCategory: vi.fn(),
    getDailyVolume: vi.fn(),
    getHighActivityAccounts: vi.fn(),
    getCustomerHistory: vi.fn(),
  },
}));

vi.mock('../api/customersApi', () => ({
  customersApi: {
    getAllCustomers: vi.fn(),
    getCustomersPaged: vi.fn(),
  },
}));

describe('New Enterprise Features UI Verification (Features 1, 2, and 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    customersApi.getAllCustomers.mockResolvedValue([]);
    reportsApi.getTopAccounts.mockResolvedValue([]);
    reportsApi.getHighActivityAccounts.mockResolvedValue([]);
  });

  it('Feature 1 & 4: displays grouped failed categories with drill-down and handles Admin account approval/rejection', async () => {
    dashboardApi.getSummary.mockResolvedValue({
      totalCustomers: 4,
      totalAccounts: 6,
      activeAccounts: 5,
      frozenAccounts: 1,
      inactiveAccounts: 0,
      totalTransactions: 20,
      successfulTransactions: 16,
      failedTransactions: 3,
      rejectedTransactions: 1,
      totalDepositAmount: 50000,
      totalWithdrawalAmount: 10000,
      totalTransferAmount: 5000,
      dailyTrends: [],
      typeDistribution: [],
      recentTransactions: [],
      recentFailures: [],
      topActiveAccounts: [],
      totalFailedCategoryCount: 4,
      failedCategories: [
        {
          errorCategory: 'INSUFFICIENT_BALANCE',
          transactionCount: 3,
          attemptedAmount: 9000,
          percentageOfFailures: 75,
        },
        {
          errorCategory: 'INACTIVE_ACCOUNT',
          transactionCount: 1,
          attemptedAmount: 1000,
          percentageOfFailures: 25,
        },
      ],
    });

    transactionsApi.searchFailedTransactions.mockResolvedValue({
      content: [
        {
          id: 501,
          transactionId: 'FAIL-INSUF-1',
          transactionType: 'WITHDRAWAL',
          failureReason: 'Insufficient funds on NG1000000001',
          amount: 5000,
          failedAt: '2026-12-10T10:15:00',
        },
      ],
      page: 0,
      size: 8,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    accountRequestsApi.getRequests.mockResolvedValue({
      content: [
        {
          id: 91,
          requestId: 'REQ-ABC123456',
          customerId: 12,
          customerName: 'Neha Verma',
          customerEmail: 'neha@example.com',
          accountType: 'SAVINGS',
          initialBalance: 5000,
          status: 'PENDING',
          requestedAt: '2026-12-10T09:30:00',
          notificationStatus: 'NOT_APPLICABLE',
        },
      ],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    accountRequestsApi.approveRequest.mockResolvedValue({
      id: 91,
      requestId: 'REQ-ABC123456',
      customerName: 'Neha Verma',
      customerEmail: 'neha@example.com',
      status: 'APPROVED',
      createdAccountNumber: 'NG1000000091',
      notificationStatus: 'SENT',
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <AdminDashboardPage />
        </MemoryRouter>
      </ToastProvider>
    );

    // Feature 1: Each failure category appears once + Total Failed Transactions shown + clickable drill-down
    await waitFor(() =>
      expect(screen.getByText('Total Failed Transactions: 4')).toBeInTheDocument()
    );
    expect(screen.getAllByText('INSUFFICIENT_BALANCE')).toHaveLength(1);
    expect(screen.getByText('INACTIVE_ACCOUNT')).toBeInTheDocument();

    fireEvent.click(screen.getByText('INSUFFICIENT_BALANCE'));
    await waitFor(() =>
      expect(transactionsApi.searchFailedTransactions).toHaveBeenCalledWith(
        expect.objectContaining({ errorCategory: 'INSUFFICIENT_BALANCE' })
      )
    );
    await waitFor(() => expect(screen.getByText('FAIL-INSUF-1')).toBeInTheDocument());

    // Feature 4: Switch to Account Opening Requests tab and Approve
    fireEvent.click(screen.getByRole('tab', { name: /Account Opening Requests/i }));
    await waitFor(() => expect(screen.getByText('REQ-ABC123456')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /^Approve$/i }));
    await waitFor(() => expect(accountRequestsApi.approveRequest).toHaveBeenCalledWith(91));
    await waitFor(() =>
      expect(screen.getAllByText(/Account successfully approved and created\./i).length).toBeGreaterThanOrEqual(1)
    );
  });

  it('Feature 2: validates custom Minimum Successful Transactions numeric input and applies custom threshold', async () => {
    reportsApi.getHighActivityAccounts.mockResolvedValue([
      {
        accountId: 7,
        accountNumber: 'NG1000000007',
        accountType: 'SAVINGS',
        customerName: 'Kavya Nair',
        customerEmail: 'kavya@example.com',
        currentBalance: 35000,
        transactionCount: 28,
        totalAmountTransacted: 120000,
      },
    ]);

    render(
      <MemoryRouter>
        <ReportsAnalyticsPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /4\. High-Activity Accounts/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/Minimum Successful Transactions/i)).toBeInTheDocument()
    );

    const input = screen.getByLabelText(/Minimum Successful Transactions/i);

    // Zero rejected client-side
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/i }));
    expect(screen.getByText(/greater than 0/i)).toBeInTheDocument();

    // Negative rejected client-side
    fireEvent.change(input, { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/i }));
    expect(screen.getByText(/greater than 0/i)).toBeInTheDocument();

    // Non-numeric rejected client-side
    fireEvent.change(input, { target: { value: '12.5' } });
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/i }));
    expect(screen.getByText(/valid positive whole number/i)).toBeInTheDocument();

    // Valid custom count (e.g. 25) queries API with 25
    fireEvent.change(input, { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/i }));

    await waitFor(() =>
      expect(reportsApi.getHighActivityAccounts).toHaveBeenCalledWith(25)
    );
    expect(screen.getByText('NG1000000007')).toBeInTheDocument();
  });

  it('Task 3 Reports Verification: verifies Failed by Reason category grouping/date filter/drill-down, Daily Volume, Top Accounts, Customer History, and error/empty states', async () => {
    customersApi.getAllCustomers.mockResolvedValue([
      { id: 1, fullName: 'Aarav Sharma', email: 'aarav@example.com' },
    ]);
    reportsApi.getTopAccounts.mockResolvedValue([
      {
        accountId: 1,
        accountNumber: 'NG1000000001',
        accountType: 'SAVINGS',
        accountStatus: 'ACTIVE',
        customerName: 'Aarav Sharma',
        currentBalance: 40000,
        totalTransactions: 14,
        totalMonetaryVolume: 155000,
      },
    ]);
    reportsApi.getFailedByCategory.mockResolvedValue({
      totalFailedTransactions: 5,
      categories: [
        {
          errorCategory: 'INSUFFICIENT_BALANCE',
          transactionCount: 3,
          attemptedAmount: 9000,
          percentageOfFailures: 60,
        },
        {
          errorCategory: 'DUPLICATE_TRANSACTION',
          transactionCount: 2,
          attemptedAmount: 1000,
          percentageOfFailures: 40,
        },
      ],
    });
    transactionsApi.searchFailedTransactions.mockResolvedValue({
      content: [
        {
          id: 88,
          transactionId: 'FAIL-DRILL-88',
          transactionType: 'WITHDRAWAL',
          failureReason: 'Insufficient funds on NG1000000001',
          amount: 3000,
          failedAt: '2026-12-10T11:00:00',
        },
      ],
      page: 0,
      size: 8,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });
    reportsApi.getDailyVolume.mockRejectedValueOnce(new Error('Invalid date range')).mockResolvedValueOnce([]);
    reportsApi.getCustomerHistory.mockResolvedValue([
      {
        transactionId: 'HIST-TX-1',
        transactionType: 'DEPOSIT',
        sourceAccountNumber: null,
        destinationAccountNumber: 'NG1000000001',
        amount: 5000,
        status: 'SUCCESS',
        processedByThread: 'txn-worker-1',
        processingDurationMs: 6,
        transactionTimestamp: '2026-12-10T09:00:00',
      },
    ]);

    render(
      <MemoryRouter>
        <ReportsAnalyticsPage />
      </MemoryRouter>
    );

    // Report 1: Top Accounts renders live rows
    await waitFor(() => expect(screen.getByText('NG1000000001')).toBeInTheDocument());
    expect(screen.getByText('₹1,55,000.00')).toBeInTheDocument();

    // Report 2: Failed by Reason shows grouped categories + Total Failed Transactions + Date Filter + Drill-Down
    fireEvent.click(screen.getByRole('button', { name: /2\. Failed by Reason/i }));
    await waitFor(() =>
      expect(screen.getByText('Total Failed Transactions: 5')).toBeInTheDocument()
    );
    expect(screen.getByText('INSUFFICIENT_BALANCE')).toBeInTheDocument();
    expect(screen.getByText('DUPLICATE_TRANSACTION')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-12-01' } });
    await waitFor(() =>
      expect(reportsApi.getFailedByCategory).toHaveBeenCalledWith({
        fromDate: '2026-12-01',
        toDate: '',
      })
    );

    fireEvent.click(screen.getByText('INSUFFICIENT_BALANCE'));
    await waitFor(() =>
      expect(transactionsApi.searchFailedTransactions).toHaveBeenCalledWith(
        expect.objectContaining({ errorCategory: 'INSUFFICIENT_BALANCE', fromDate: '2026-12-01' })
      )
    );
    await waitFor(() => expect(screen.getByText('FAIL-DRILL-88')).toBeInTheDocument());

    // Report 3: ErrorState renders & retry recovers to EmptyState
    fireEvent.click(screen.getByRole('button', { name: /3\. Daily Volume by Type/i }));
    await waitFor(() =>
      expect(screen.getByText('Unable to execute analytical report')).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => expect(screen.getByText('No analytical rows returned')).toBeInTheDocument());

    // Report 5: Customer History renders thread telemetry & transaction ID
    fireEvent.click(screen.getByRole('button', { name: /5\. Customer History/i }));
    await waitFor(() => expect(screen.getByText('HIST-TX-1')).toBeInTheDocument());
  });
});
