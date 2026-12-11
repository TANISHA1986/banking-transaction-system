import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../api/authApi';
import { ApiClientError } from '../api/client';
import { customerPortalApi } from '../api/customerPortalApi';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { CustomerAccountsPage } from '../pages/CustomerAccountsPage';
import { CustomerDashboardPage } from '../pages/CustomerDashboardPage';
import { CustomerPaymentsPage } from '../pages/CustomerPaymentsPage';
import { CustomerProfilePage } from '../pages/CustomerProfilePage';
import { CustomerTransactionsPage } from '../pages/CustomerTransactionsPage';
import { clearStoredSession, writeStoredSession } from '../utils/authSession';

const SAMPLE_CUSTOMER_USER = {
  id: 21,
  username: 'alice.cust',
  fullName: 'Alice Customer',
  email: 'alice@example.com',
  role: 'CUSTOMER',
  enabled: true,
  customerId: 77,
};

const SAMPLE_ACCOUNTS = [
  {
    id: 101,
    accountNumber: 'NG1000000101',
    customerId: 77,
    customerName: 'Alice Customer',
    accountType: 'SAVINGS',
    balance: 15000,
    status: 'ACTIVE',
    createdAt: '2026-12-01T10:00:00',
    updatedAt: '2026-12-02T09:00:00',
  },
  {
    id: 102,
    accountNumber: 'NG1000000102',
    customerId: 77,
    customerName: 'Alice Customer',
    accountType: 'CURRENT',
    balance: 5000,
    status: 'ACTIVE',
    createdAt: '2026-12-01T10:05:00',
    updatedAt: '2026-12-02T09:00:00',
  },
];

function renderWithAuth(ui, initialEntry = '/customer/dashboard') {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="*" element={ui} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

describe('Phase 2D Customer Dashboard & Self-Service Portal Pages', () => {
  beforeEach(() => {
    clearStoredSession();
    vi.restoreAllMocks();
    writeStoredSession({
      token: 'cust-jwt',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      user: SAMPLE_CUSTOMER_USER,
    });
    vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue(SAMPLE_CUSTOMER_USER);
  });

  afterEach(() => {
    clearStoredSession();
  });

  it('renders CustomerDashboardPage balances, own accounts, and recent transactions from customerPortalApi', async () => {
    vi.spyOn(customerPortalApi, 'getProfile').mockResolvedValue({
      id: 77,
      fullName: 'Alice Customer',
      email: 'alice@example.com',
      phone: '9876543210',
      createdAt: '2026-12-01T09:00:00',
    });
    vi.spyOn(customerPortalApi, 'getAccounts').mockResolvedValue(SAMPLE_ACCOUNTS);
    vi.spyOn(customerPortalApi, 'getAccountRequests').mockResolvedValue([
      {
        id: 1,
        requestId: 'REQ-PEND-001',
        customerId: 77,
        accountType: 'SAVINGS',
        initialBalance: 1000,
        status: 'PENDING',
        requestedAt: '2026-12-10T10:00:00',
      },
    ]);
    vi.spyOn(customerPortalApi, 'getTransactions').mockResolvedValue({
      content: [
        {
          id: 501,
          transactionId: 'ALICE-TX-501',
          transactionType: 'DEPOSIT',
          amount: 2500,
          sourceAccountNumber: null,
          destinationAccountNumber: 'NG1000000101',
          status: 'SUCCESS',
          createdAt: '2026-12-02T08:30:00',
        },
      ],
      page: 0,
      size: 6,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });

    renderWithAuth(<CustomerDashboardPage />);

    await waitFor(() => expect(screen.getByText('₹20,000.00')).toBeInTheDocument());
    expect(screen.getByText('NG1000000101')).toBeInTheDocument();
    expect(screen.getByText('NG1000000102')).toBeInTheDocument();
    expect(screen.getByText('ALICE-TX-501')).toBeInTheDocument();
    expect(screen.getByText('REQ-PEND-001')).toBeInTheDocument();
    expect(screen.getByText('CUST-#77')).toBeInTheDocument();
  });

  it('submits a pending bank account opening request in CustomerAccountsPage without passing customerId', async () => {
    const getAccountsSpy = vi
      .spyOn(customerPortalApi, 'getAccounts')
      .mockResolvedValue(SAMPLE_ACCOUNTS);
    const getReqSpy = vi
      .spyOn(customerPortalApi, 'getAccountRequests')
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 11,
          requestId: 'REQ-NEW-103',
          customerId: 77,
          accountType: 'CURRENT',
          initialBalance: 2500,
          status: 'PENDING',
          requestedAt: '2026-12-10T12:00:00',
        },
      ]);
    const submitSpy = vi.spyOn(customerPortalApi, 'submitAccountRequest').mockResolvedValue({
      id: 11,
      requestId: 'REQ-NEW-103',
      customerId: 77,
      accountType: 'CURRENT',
      initialBalance: 2500,
      status: 'PENDING',
    });

    renderWithAuth(<CustomerAccountsPage />, '/customer/accounts');

    await waitFor(() => expect(screen.getByText('NG1000000101')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Request New Account/i }));

    fireEvent.change(screen.getByLabelText(/Account Type/i), { target: { value: 'CURRENT' } });
    fireEvent.change(screen.getByLabelText(/Initial Opening Deposit/i), {
      target: { value: '2500' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Submit Account Request/i }));

    await waitFor(() =>
      expect(submitSpy).toHaveBeenCalledWith({ accountType: 'CURRENT', initialBalance: 2500 })
    );
    expect(submitSpy.mock.calls[0][0].customerId).toBeUndefined();
    await waitFor(() => expect(screen.getByText('REQ-NEW-103')).toBeInTheDocument());
    expect(
      screen.getByText(/Your bank account opening request has been submitted successfully\. It is awaiting admin approval\./i)
    ).toBeInTheDocument();
    expect(getAccountsSpy).toHaveBeenCalledTimes(2);
    expect(getReqSpy).toHaveBeenCalledTimes(2);
  });

  it('executes customer deposit and transfer with confirmation dialog, receipt, and 403 error display', async () => {
    vi.spyOn(customerPortalApi, 'getAccounts').mockResolvedValue(SAMPLE_ACCOUNTS);
    const depositSpy = vi.spyOn(customerPortalApi, 'deposit').mockResolvedValueOnce({
      id: 900,
      transactionId: 'CUST-DEP-900',
      transactionType: 'DEPOSIT',
      amount: 300,
      sourceAccountId: null,
      sourceAccountNumber: null,
      destinationAccountId: 101,
      destinationAccountNumber: 'NG1000000101',
      status: 'SUCCESS',
      description: 'Cash deposit',
      createdAt: '2026-12-02T15:05:00',
    });
    const transferSpy = vi.spyOn(customerPortalApi, 'transfer').mockResolvedValueOnce({
      id: 901,
      transactionId: 'CUST-TRF-901',
      transactionType: 'TRANSFER',
      amount: 750,
      sourceAccountId: 101,
      sourceAccountNumber: 'NG1000000101',
      destinationAccountId: 202,
      destinationAccountNumber: 'NG1000000202',
      status: 'SUCCESS',
      description: 'Rent payment',
      createdAt: '2026-12-02T15:10:00',
    });

    renderWithAuth(<CustomerPaymentsPage />, '/customer/payments?mode=DEPOSIT');

    await waitFor(() =>
      expect(screen.getByRole('option', { name: /NG1000000101/ })).toBeInTheDocument()
    );

    // 1. Execute customer deposit
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '101' } });
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: /Execute Deposit/i }));

    await waitFor(() => expect(screen.getByText(/Confirm Deposit Credit/i)).toBeInTheDocument());
    const depositBtns = screen.getAllByRole('button', { name: /Execute Deposit/i });
    fireEvent.click(depositBtns[depositBtns.length - 1]);

    await waitFor(() => expect(depositSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getAllByText('CUST-DEP-900').length).toBeGreaterThanOrEqual(1)
    );

    // 2. Switch to Transfer tab and send to external Destination Account ID 202
    fireEvent.click(screen.getByRole('tab', { name: /Transfer/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/Destination Account ID/i)).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByRole('option', { name: /NG1000000101/ })).toBeInTheDocument()
    );

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '101' } });
    fireEvent.change(screen.getByLabelText(/Destination Account ID/i), { target: { value: '202' } });
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '750' } });
    fireEvent.click(screen.getByRole('button', { name: /Execute Fund Transfer/i }));

    await waitFor(() =>
      expect(screen.getByText(/Confirm Atomic Fund Transfer/i)).toBeInTheDocument()
    );
    const confirmBtns = screen.getAllByRole('button', { name: /Execute Fund Transfer/i });
    fireEvent.click(confirmBtns[confirmBtns.length - 1]);

    await waitFor(() => expect(transferSpy).toHaveBeenCalledTimes(1));
    expect(transferSpy.mock.calls[0][0]).toMatchObject({
      sourceAccountId: 101,
      destinationAccountId: 202,
      amount: 750,
    });
    await waitFor(() =>
      expect(screen.getAllByText('CUST-TRF-901').length).toBeGreaterThanOrEqual(1)
    );

    // 3. Backend 403 ownership error renders gracefully
    transferSpy.mockRejectedValueOnce(
      new ApiClientError({
        status: 403,
        error: 'Forbidden',
        message: 'You do not have access to this account',
      })
    );
    fireEvent.change(selects[0], { target: { value: '101' } });
    fireEvent.change(screen.getByLabelText(/Destination Account ID/i), { target: { value: '202' } });
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '100' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Execute Fund Transfer/i })[0]);
    await waitFor(() =>
      expect(screen.getByText(/Confirm Atomic Fund Transfer/i)).toBeInTheDocument()
    );
    const confirmBtns2 = screen.getAllByRole('button', { name: /Execute Fund Transfer/i });
    fireEvent.click(confirmBtns2[confirmBtns2.length - 1]);

    await waitFor(() =>
      expect(screen.getByText(/You do not have access to this account/i)).toBeInTheDocument()
    );
  });

  it('filters CustomerTransactionsPage and inspects receipt drawer via customerPortalApi', async () => {
    vi.spyOn(customerPortalApi, 'getAccounts').mockResolvedValue(SAMPLE_ACCOUNTS);
    const getTxSpy = vi.spyOn(customerPortalApi, 'getTransactions').mockResolvedValue({
      content: [
        {
          id: 700,
          transactionId: 'CUST-TX-700',
          transactionType: 'WITHDRAWAL',
          amount: 400,
          sourceAccountNumber: 'NG1000000101',
          destinationAccountNumber: null,
          status: 'SUCCESS',
          durationMs: 4,
          createdAt: '2026-12-02T11:00:00',
        },
      ],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });
    const detailSpy = vi.spyOn(customerPortalApi, 'getTransactionDetails').mockResolvedValue({
      id: 700,
      transactionId: 'CUST-TX-700',
      transactionType: 'WITHDRAWAL',
      amount: 400,
      sourceAccountId: 101,
      sourceAccountNumber: 'NG1000000101',
      destinationAccountId: null,
      destinationAccountNumber: null,
      status: 'SUCCESS',
      description: 'ATM cash',
      durationMs: 4,
      threadName: 'http-nio-1',
      createdAt: '2026-12-02T11:00:00',
      audits: [],
    });

    renderWithAuth(<CustomerTransactionsPage />, '/customer/transactions');

    await waitFor(() => expect(screen.getByText('CUST-TX-700')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Search customer transactions'), {
      target: { value: 'CUST-TX-700' },
    });
    await waitFor(() =>
      expect(getTxSpy).toHaveBeenCalledWith(expect.objectContaining({ search: 'CUST-TX-700' }))
    );

    fireEvent.click(screen.getByText('CUST-TX-700'));
    await waitFor(() => expect(detailSpy).toHaveBeenCalledWith('CUST-TX-700'));
    await waitFor(() => expect(screen.getByText('ATM cash')).toBeInTheDocument());
  });

  it('updates CustomerProfilePage without customerId and displays 409 email conflict errors', async () => {
    vi.spyOn(customerPortalApi, 'getProfile').mockResolvedValue({
      id: 77,
      fullName: 'Alice Customer',
      email: 'alice@example.com',
      phone: '9876543210',
      createdAt: '2026-12-01T09:00:00',
    });
    const updateSpy = vi
      .spyOn(customerPortalApi, 'updateProfile')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          error: 'Conflict',
          message: "Email 'taken@example.com' is already registered",
        })
      )
      .mockResolvedValueOnce({
        id: 77,
        fullName: 'Alice Updated',
        email: 'alice.updated@example.com',
        phone: '9988776655',
        createdAt: '2026-12-01T09:00:00',
      });

    renderWithAuth(<CustomerProfilePage />, '/customer/profile');

    await waitFor(() =>
      expect(screen.getByDisplayValue('Alice Customer')).toBeInTheDocument()
    );

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'taken@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile Changes/i }));

    await waitFor(() =>
      expect(screen.getByText(/Email 'taken@example.com' is already registered/i)).toBeInTheDocument()
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: 'Alice Updated' },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'alice.updated@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), {
      target: { value: '9988776655' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile Changes/i }));

    await waitFor(() =>
      expect(screen.getByText(/Profile changes saved to PostgreSQL/i)).toBeInTheDocument()
    );
    expect(updateSpy).toHaveBeenLastCalledWith({
      fullName: 'Alice Updated',
      email: 'alice.updated@example.com',
      phone: '9988776655',
    });
    expect(updateSpy.mock.calls[1][0].customerId).toBeUndefined();
  });

  it('executes customer withdrawal with insufficient-balance 422 handling and valid completion', async () => {
    vi.spyOn(customerPortalApi, 'getAccounts').mockResolvedValue(SAMPLE_ACCOUNTS);
    const withdrawSpy = vi
      .spyOn(customerPortalApi, 'withdraw')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 422,
          error: 'Unprocessable Content',
          message: 'Insufficient balance in source account',
        })
      )
      .mockResolvedValueOnce({
        id: 902,
        transactionId: 'CUST-WDR-902',
        transactionType: 'WITHDRAWAL',
        amount: 250,
        sourceAccountId: 101,
        sourceAccountNumber: 'NG1000000101',
        destinationAccountId: null,
        destinationAccountNumber: null,
        status: 'SUCCESS',
        description: 'Branch cash',
        createdAt: '2026-12-02T15:20:00',
      });

    renderWithAuth(<CustomerPaymentsPage />, '/customer/payments?mode=WITHDRAWAL');

    await waitFor(() =>
      expect(screen.getByRole('option', { name: /NG1000000101/ })).toBeInTheDocument()
    );

    fireEvent.change(screen.getByRole('combobox'), { target: { value: '101' } });
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '99999' } });
    fireEvent.click(screen.getByRole('button', { name: /Execute Withdrawal/i }));
    await waitFor(() => expect(screen.getByText(/Confirm Withdrawal Debit/i)).toBeInTheDocument());
    let btns = screen.getAllByRole('button', { name: /Execute Withdrawal/i });
    fireEvent.click(btns[btns.length - 1]);

    await waitFor(() =>
      expect(screen.getByText(/Insufficient balance in source account/i)).toBeInTheDocument()
    );

    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '250' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Execute Withdrawal/i })[0]);
    await waitFor(() => expect(screen.getByText(/Confirm Withdrawal Debit/i)).toBeInTheDocument());
    btns = screen.getAllByRole('button', { name: /Execute Withdrawal/i });
    fireEvent.click(btns[btns.length - 1]);

    await waitFor(() => expect(withdrawSpy).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getAllByText('CUST-WDR-902').length).toBeGreaterThanOrEqual(1)
    );
  });

  it('keeps profile saved notice when session refresh fails after updateProfile succeeds', async () => {
    vi.spyOn(customerPortalApi, 'getProfile').mockResolvedValue({
      id: 77,
      fullName: 'Alice Customer',
      email: 'alice@example.com',
      phone: '9876543210',
      createdAt: '2026-12-01T09:00:00',
    });
    vi.spyOn(customerPortalApi, 'updateProfile').mockResolvedValueOnce({
      id: 77,
      fullName: 'Alice Resync',
      email: 'alice@example.com',
      phone: '9876543210',
      createdAt: '2026-12-01T09:00:00',
    });
    vi.spyOn(authApi, 'getCurrentUser').mockRejectedValueOnce(new Error('Transient network drop'));

    renderWithAuth(<CustomerProfilePage />, '/customer/profile');

    await waitFor(() =>
      expect(screen.getByDisplayValue('Alice Customer')).toBeInTheDocument()
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: 'Alice Resync' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile Changes/i }));

    await waitFor(() =>
      expect(screen.getByText(/Profile changes saved to PostgreSQL/i)).toBeInTheDocument()
    );
    expect(screen.queryByText(/Could not update profile/i)).not.toBeInTheDocument();
  });

  it('syncs URL search params and recovers via retry on CustomerTransactionsPage network error', async () => {
    vi.spyOn(customerPortalApi, 'getAccounts').mockResolvedValue(SAMPLE_ACCOUNTS);
    const getTxSpy = vi
      .spyOn(customerPortalApi, 'getTransactions')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: null,
          error: 'Network Unavailable',
          message: 'Unable to reach backend',
          isNetworkError: true,
        })
      )
      .mockResolvedValue({
        content: [
          {
            id: 801,
            transactionId: 'RETRY-OK',
            transactionType: 'DEPOSIT',
            amount: 1000,
            sourceAccountNumber: null,
            destinationAccountNumber: 'NG1000000101',
            status: 'SUCCESS',
            durationMs: 3,
            createdAt: '2026-12-02T15:24:00',
          },
        ],
        page: 0,
        size: 20,
        totalElements: 1,
        totalPages: 1,
        first: true,
        last: true,
      });

    renderWithAuth(
      <>
        <Link to="/customer/transactions?search=RETRY-OK">Navigate Search</Link>
        <CustomerTransactionsPage />
      </>,
      '/customer/transactions'
    );

    await waitFor(() => expect(screen.getByText(/Unable to reach backend/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Retry Request/i }));
    await waitFor(() => expect(screen.getByText('RETRY-OK')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('link', { name: 'Navigate Search' }));
    await waitFor(() =>
      expect(getTxSpy).toHaveBeenCalledWith(expect.objectContaining({ search: 'RETRY-OK' }))
    );
  });

  it('renders empty account opening requests cleanly and surfaces HTTP 500 errors with retry recovery on CustomerDashboardPage', async () => {
    vi.spyOn(customerPortalApi, 'getProfile').mockResolvedValue({
      id: 77,
      fullName: 'Alice Customer',
      email: 'alice@example.com',
      phone: '9876543210',
      createdAt: '2026-12-01T09:00:00',
    });
    vi.spyOn(customerPortalApi, 'getAccounts').mockResolvedValue([]);
    vi.spyOn(customerPortalApi, 'getTransactions').mockResolvedValue({
      content: [],
      page: 0,
      size: 6,
      totalElements: 0,
      totalPages: 0,
      first: true,
      last: true,
    });
    const reqSpy = vi
      .spyOn(customerPortalApi, 'getAccountRequests')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 500,
          error: 'Internal Server Error',
          message: 'An unexpected internal error occurred',
        })
      )
      .mockResolvedValueOnce([]);

    renderWithAuth(<CustomerDashboardPage />);

    await waitFor(() =>
      expect(screen.getByText('Unable to load your BankCore overview')).toBeInTheDocument()
    );
    expect(screen.getByText(/An unexpected internal error occurred/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() =>
      expect(screen.getByText('No account opening requests yet')).toBeInTheDocument()
    );
    expect(reqSpy).toHaveBeenCalledTimes(2);
  });
});
