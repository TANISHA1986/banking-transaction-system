import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomersPage } from '../pages/CustomersPage';
import { DepositsPage } from '../pages/DepositsPage';
import { ToastProvider } from '../context/ToastContext';
import { customersApi } from '../api/customersApi';
import { accountsApi } from '../api/accountsApi';
import { transactionsApi } from '../api/transactionsApi';

vi.mock('../api/customersApi', () => ({
  customersApi: {
    getCustomersPaged: vi.fn(),
    getAllCustomers: vi.fn(),
    createCustomer: vi.fn(),
    updateCustomer: vi.fn(),
  },
}));

vi.mock('../api/accountsApi', () => ({
  accountsApi: {
    getAccounts: vi.fn(),
    getAccountsByCustomer: vi.fn(),
  },
}));

vi.mock('../api/transactionsApi', () => ({
  transactionsApi: {
    deposit: vi.fn(),
  },
}));

describe('CustomersPage & DepositsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads paginated customers and submits new customer modal', async () => {
    customersApi.getCustomersPaged.mockResolvedValue({
      content: [
        {
          id: 1,
          fullName: 'Aarav Sharma',
          email: 'aarav@example.com',
          phone: '9876543210',
          createdAt: '2026-12-01T10:00:00',
        },
      ],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });
    customersApi.createCustomer.mockResolvedValue({
      id: 2,
      fullName: 'Meera Joshi',
      email: 'meera@example.com',
      phone: '9876501234',
      createdAt: '2026-12-01T11:00:00',
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/customers']}>
          <Routes>
            <Route path="/customers" element={<CustomersPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /New Customer/i }));
    fireEvent.change(screen.getByPlaceholderText('e.g. Aarav Sharma'), {
      target: { value: 'Meera Joshi' },
    });
    fireEvent.change(screen.getByPlaceholderText('name@company.com'), {
      target: { value: 'meera@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('9876543210'), {
      target: { value: '9876501234' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Register Customer/i }));

    await waitFor(() => {
      expect(customersApi.createCustomer).toHaveBeenCalledWith({
        fullName: 'Meera Joshi',
        email: 'meera@example.com',
        phone: '9876501234',
      });
    });
  });

  it('submits a deposit after confirmation dialog and displays receipt', async () => {
    accountsApi.getAccounts.mockResolvedValue({
      content: [
        {
          id: 1,
          accountNumber: 'NG1000000001',
          customerName: 'Aarav Sharma',
          status: 'ACTIVE',
          balance: 10000,
        },
      ],
    });
    transactionsApi.deposit.mockResolvedValue({
      id: 100,
      transactionId: 'TXN-DEP-LIVE-1',
      transactionType: 'DEPOSIT',
      amount: 2500,
      sourceAccountNumber: null,
      destinationAccountId: 1,
      destinationAccountNumber: 'NG1000000001',
      status: 'SUCCESS',
      description: 'Cash credit',
      createdAt: '2026-12-01T11:32:00',
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/deposits']}>
          <Routes>
            <Route path="/deposits" element={<DepositsPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/NG1000000001/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } });
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: /Execute Deposit/i }));

    await waitFor(() => {
      expect(screen.getByText('Confirm Deposit Credit')).toBeInTheDocument();
    });

    const confirmButtons = screen.getAllByRole('button', { name: /Execute Deposit/i });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(transactionsApi.deposit).toHaveBeenCalledTimes(1);
      expect(screen.getAllByText('TXN-DEP-LIVE-1').length).toBeGreaterThanOrEqual(2);
    });
  });
});
