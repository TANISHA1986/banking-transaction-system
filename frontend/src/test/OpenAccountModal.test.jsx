import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenAccountModal } from '../components/accounts/OpenAccountModal';
import { ToastProvider } from '../context/ToastContext';
import { customersApi } from '../api/customersApi';
import { accountsApi } from '../api/accountsApi';
import { ApiClientError } from '../api/client';

vi.mock('../api/customersApi', () => ({
  customersApi: {
    getAllCustomers: vi.fn(),
    createCustomer: vi.fn(),
  },
}));

vi.mock('../api/accountsApi', () => ({
  accountsApi: {
    createAccount: vi.fn(),
  },
}));

function renderModal(onCreated = vi.fn(), onClose = vi.fn()) {
  return render(
    <ToastProvider>
      <OpenAccountModal open={true} onCreated={onCreated} onClose={onClose} />
    </ToastProvider>
  );
}

describe('OpenAccountModal — Customer Selection & Creation Workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows creating a new customer inline, auto-selects them, and opens an account (Workflows 1 & 2)', async () => {
    const existing = [
      { id: 1, fullName: 'Aarav Sharma', email: 'aarav@example.com', phone: '9876543210', createdAt: '2026-12-01T09:00:00' },
    ];
    const newlyCreated = {
      id: 9,
      fullName: 'Riya Kapoor',
      email: 'riya.kapoor@example.com',
      phone: '9822001122',
      createdAt: '2026-12-01T11:50:00',
    };

    customersApi.getAllCustomers
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce([...existing, newlyCreated]);
    customersApi.createCustomer.mockResolvedValue(newlyCreated);
    accountsApi.createAccount.mockResolvedValue({
      id: 15,
      accountNumber: 'NG1000000015',
      customerId: 9,
      customerName: 'Riya Kapoor',
      accountType: 'CURRENT',
      balance: 25000,
      status: 'ACTIVE',
    });

    const onCreated = vi.fn();
    const onClose = vi.fn();
    renderModal(onCreated, onClose);

    await waitFor(() => {
      expect(screen.getByText(/Aarav Sharma/)).toBeInTheDocument();
    });

    // Switch to Option B: Create New Customer
    fireEvent.click(screen.getByRole('button', { name: /Option B: Add New Customer/i }));

    fireEvent.change(screen.getByPlaceholderText('e.g. Aarav Sharma'), {
      target: { value: 'Riya Kapoor' },
    });
    fireEvent.change(screen.getByPlaceholderText('name@company.com'), {
      target: { value: 'riya.kapoor@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('9876543210'), {
      target: { value: '9822001122' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Create Customer & Select/i }));

    await waitFor(() => {
      expect(customersApi.createCustomer).toHaveBeenCalledWith({
        fullName: 'Riya Kapoor',
        email: 'riya.kapoor@example.com',
        phone: '9822001122',
      });
      expect(screen.getByText(/Selected Customer Details/i)).toBeInTheDocument();
      expect(screen.getByText('ID #9')).toBeInTheDocument();
    });

    // Continue opening account without leaving modal
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: 'CURRENT' } });
    fireEvent.change(screen.getByDisplayValue('0.00'), { target: { value: '25000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Open Account$/i }));

    await waitFor(() => {
      expect(accountsApi.createAccount).toHaveBeenCalledWith({
        customerId: 9,
        accountType: 'CURRENT',
        initialBalance: 25000,
      });
      expect(onCreated).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('allows searching and selecting an existing customer and opening an account (Workflow 3)', async () => {
    customersApi.getAllCustomers.mockResolvedValue([
      { id: 1, fullName: 'Aarav Sharma', email: 'aarav@example.com', phone: '9876543210', createdAt: '2026-12-01T09:00:00' },
      { id: 2, fullName: 'Vikram Singh', email: 'vikram@example.com', phone: '9811112222', createdAt: '2026-12-01T09:10:00' },
    ]);
    accountsApi.createAccount.mockResolvedValue({
      id: 16,
      accountNumber: 'NG1000000016',
      customerId: 2,
      customerName: 'Vikram Singh',
      accountType: 'SAVINGS',
      balance: 5000,
      status: 'ACTIVE',
    });

    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Vikram Singh/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Search existing customers'), {
      target: { value: 'vikram' },
    });

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '2' } });

    await waitFor(() => {
      expect(screen.getByText('ID #2')).toBeInTheDocument();
      expect(screen.getByText('vikram@example.com')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByDisplayValue('0.00'), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Open Account$/i }));

    await waitFor(() => {
      expect(accountsApi.createAccount).toHaveBeenCalledWith({
        customerId: 2,
        accountType: 'SAVINGS',
        initialBalance: 5000,
      });
    });
  });

  it('prevents account creation when customer creation hits duplicate email or validation errors (Workflows 4 & 5)', async () => {
    customersApi.getAllCustomers.mockResolvedValue([]);
    customersApi.createCustomer.mockRejectedValue(
      new ApiClientError({
        status: 409,
        message: "Customer with email 'dup@example.com' already exists",
      })
    );

    renderModal();

    fireEvent.click(screen.getByRole('button', { name: /Option B: Add New Customer/i }));

    // Invalid input check (Workflow 5)
    fireEvent.click(screen.getByRole('button', { name: /Create Customer & Select/i }));
    await waitFor(() => {
      expect(screen.getByText('Full name is required')).toBeInTheDocument();
      expect(screen.getByText('Email address is required')).toBeInTheDocument();
    });
    expect(customersApi.createCustomer).not.toHaveBeenCalled();

    // Duplicate email error check (Workflow 4)
    fireEvent.change(screen.getByPlaceholderText('e.g. Aarav Sharma'), {
      target: { value: 'Dup User' },
    });
    fireEvent.change(screen.getByPlaceholderText('name@company.com'), {
      target: { value: 'dup@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Customer & Select/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/already exists/i);
    });
    expect(accountsApi.createAccount).not.toHaveBeenCalled();
  });

  it('displays server error and keeps modal open when account creation fails (Workflow 6)', async () => {
    customersApi.getAllCustomers.mockResolvedValue([
      { id: 1, fullName: 'Aarav Sharma', email: 'aarav@example.com', phone: '9876543210', createdAt: '2026-12-01T09:00:00' },
    ]);
    accountsApi.createAccount.mockRejectedValue(
      new ApiClientError({
        status: 400,
        message: 'Initial balance cannot be negative',
      })
    );

    const onClose = vi.fn();
    renderModal(vi.fn(), onClose);

    await waitFor(() => {
      expect(screen.getByText(/Aarav Sharma/)).toBeInTheDocument();
    });

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /^Open Account$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Initial balance cannot be negative/i);
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
