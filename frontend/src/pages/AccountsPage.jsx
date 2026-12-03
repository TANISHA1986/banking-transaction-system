import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CreditCard,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { accountsApi } from '../api/accountsApi';
import { transactionsApi } from '../api/transactionsApi';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchInput } from '../components/ui/SearchInput';
import { FilterDropdown } from '../components/ui/FilterDropdown';
import { DataTable } from '../components/ui/DataTable';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { OpenAccountModal } from '../components/accounts/OpenAccountModal';
import { formatDateTime, formatINR } from '../utils/formatters';

export function AccountsPage() {
  const { addToast } = useToast();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [openCreateModal, setOpenCreateModal] = useState(false);

  const [selectedAccount, setSelectedAccount] = useState(null);
  const [accountTxs, setAccountTxs] = useState([]);
  const [txLoading, setTxLoading] = useState(false);

  const [pendingStatusChange, setPendingStatusChange] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await accountsApi.getAccounts({
        page,
        size,
        sortBy,
        sortDir,
        search: debouncedSearch,
        status: statusFilter,
        accountType: typeFilter,
      });
      setPagedData(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, size, sortBy, sortDir, debouncedSearch, statusFilter, typeFilter]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const openAccountDrawer = async (account) => {
    setSelectedAccount(account);
    setTxLoading(true);
    try {
      const txPage = await transactionsApi.getTransactionsByAccount(account.id, {
        page: 0,
        size: 6,
      });
      setAccountTxs(txPage?.content || []);
    } catch {
      setAccountTxs([]);
    } finally {
      setTxLoading(false);
    }
  };

  const confirmStatusUpdate = async () => {
    if (!pendingStatusChange) return;
    setStatusUpdating(true);
    try {
      const updated = await accountsApi.updateAccountStatus(
        pendingStatusChange.account.id,
        pendingStatusChange.nextStatus
      );
      addToast({
        type: 'success',
        title: 'Account Status Updated',
        message: `${updated.accountNumber} is now ${updated.status}.`,
      });
      if (selectedAccount?.id === updated.id) {
        setSelectedAccount(updated);
      }
      setPendingStatusChange(null);
      loadAccounts();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Status Update Failed',
        message: err.message,
      });
    } finally {
      setStatusUpdating(false);
    }
  };

  const columns = [
    {
      key: 'accountNumber',
      header: 'Account Number',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{row.accountNumber}</p>
          <p className="text-[11px] text-slate-400">ID #{row.id}</p>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.customerName}</p>
          <p className="text-[11px] text-slate-500">Customer #{row.customerId}</p>
        </div>
      ),
    },
    {
      key: 'accountType',
      header: 'Type',
      render: (row) => <StatusBadge status={row.accountType} />,
    },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      numeric: true,
      render: (row) => (
        <span className="font-semibold text-slate-900">{formatINR(row.balance)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} showDot />,
    },
    {
      key: 'actions',
      header: 'Controls',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {row.status !== 'ACTIVE' && (
            <button
              type="button"
              onClick={() => setPendingStatusChange({ account: row, nextStatus: 'ACTIVE' })}
              className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              Activate
            </button>
          )}
          {row.status !== 'FROZEN' && (
            <button
              type="button"
              onClick={() => setPendingStatusChange({ account: row, nextStatus: 'FROZEN' })}
              className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100"
            >
              Freeze
            </button>
          )}
          {row.status !== 'INACTIVE' && (
            <button
              type="button"
              onClick={() => setPendingStatusChange({ account: row, nextStatus: 'INACTIVE' })}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Deactivate
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Management"
        subtitle="Manage customer SAVINGS and CURRENT accounts, monitor real-time balances, and enforce account states."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Account Management' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadAccounts}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setOpenCreateModal(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-xs font-medium text-white shadow-xs hover:bg-[#132B4C]"
            >
              <Plus className="h-3.5 w-3.5 text-[#C59B27]" />
              Open Account
            </button>
          </div>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-end lg:justify-between">
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search account number or customer name..."
          className="w-full lg:max-w-sm"
        />

        <div className="flex flex-wrap items-end gap-2.5">
          <FilterDropdown
            label="Status"
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val);
              setPage(0);
            }}
            allLabel="All Statuses"
            options={[
              { value: 'ACTIVE', label: 'ACTIVE' },
              { value: 'FROZEN', label: 'FROZEN' },
              { value: 'INACTIVE', label: 'INACTIVE' },
            ]}
          />
          <FilterDropdown
            label="Account Type"
            value={typeFilter}
            onChange={(val) => {
              setTypeFilter(val);
              setPage(0);
            }}
            allLabel="All Types"
            options={[
              { value: 'SAVINGS', label: 'SAVINGS' },
              { value: 'CURRENT', label: 'CURRENT' },
            ]}
          />
          <FilterDropdown
            label="Sort By"
            value={sortBy}
            onChange={(val) => {
              setSortBy(val || 'id');
              setPage(0);
            }}
            allLabel="Account ID"
            options={[
              { value: 'balance', label: 'Balance' },
              { value: 'accountNumber', label: 'Account Number' },
              { value: 'createdAt', label: 'Created Date' },
            ]}
          />
          <FilterDropdown
            label="Order"
            value={sortDir}
            onChange={(val) => {
              setSortDir(val || 'asc');
              setPage(0);
            }}
            allLabel="Ascending"
            options={[{ value: 'desc', label: 'Descending' }]}
          />
        </div>
      </div>

      {loading && <LoadingSkeleton variant="table" count={6} />}

      {!loading && error && (
        <ErrorState title="Unable to load accounts" error={error} onRetry={loadAccounts} />
      )}

      {!loading && !error && pagedData && (
        <>
          <DataTable
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            onRowClick={openAccountDrawer}
            emptyState={
              <EmptyState
                icon={CreditCard}
                title="No matching accounts"
                description="No accounts match the selected filters."
              />
            }
          />
          <Pagination
            page={pagedData.page}
            size={pagedData.size}
            totalElements={pagedData.totalElements}
            totalPages={pagedData.totalPages}
            first={pagedData.first}
            last={pagedData.last}
            onPageChange={setPage}
            onSizeChange={(newSize) => {
              setSize(newSize);
              setPage(0);
            }}
          />
        </>
      )}

      <OpenAccountModal
        open={openCreateModal}
        onClose={() => setOpenCreateModal(false)}
        onCreated={loadAccounts}
      />

      <ConfirmationDialog
        open={Boolean(pendingStatusChange)}
        onClose={() => setPendingStatusChange(null)}
        onConfirm={confirmStatusUpdate}
        loading={statusUpdating}
        variant={pendingStatusChange?.nextStatus === 'ACTIVE' ? 'navy' : 'danger'}
        title={`Change Account Status to ${pendingStatusChange?.nextStatus || ''}`}
        message={
          pendingStatusChange
            ? `Are you sure you want to update account ${pendingStatusChange.account.accountNumber} (${pendingStatusChange.account.customerName}) from ${pendingStatusChange.account.status} to ${pendingStatusChange.nextStatus}? Non-active accounts reject all deposits, withdrawals, and transfers.`
            : ''
        }
        confirmLabel={`Confirm ${pendingStatusChange?.nextStatus || ''}`}
      />

      <Drawer
        open={Boolean(selectedAccount)}
        onClose={() => setSelectedAccount(null)}
        title={selectedAccount?.accountNumber || 'Account Detail'}
        subtitle={
          selectedAccount
            ? `${selectedAccount.customerName} · Account ID #${selectedAccount.id}`
            : ''
        }
      >
        {selectedAccount && (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Available Balance</span>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={selectedAccount.accountType} />
                  <StatusBadge status={selectedAccount.status} showDot />
                </div>
              </div>
              <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
                {formatINR(selectedAccount.balance)}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Opened {formatDateTime(selectedAccount.createdAt)}
              </p>
            </div>

            {selectedAccount.status !== 'ACTIVE' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Transactions referencing this account are currently rejected by backend status enforcement.
                </span>
              </div>
            )}

            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Recent Account Entries
                </h3>
                <Link
                  to={`/transaction-history?accountId=${selectedAccount.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
                >
                  Full Statement
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {txLoading ? (
                <LoadingSkeleton variant="table" count={3} />
              ) : accountTxs.length === 0 ? (
                <EmptyState
                  title="No transactions recorded"
                  description="No deposits, withdrawals, or transfers have touched this account yet."
                />
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {accountTxs.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between px-4 py-3 text-xs">
                      <div>
                        <p className="font-mono font-semibold text-slate-900">{tx.transactionId}</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <StatusBadge status={tx.transactionType} />
                          <StatusBadge status={tx.status} />
                        </div>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="font-semibold text-slate-900">{formatINR(tx.amount)}</p>
                        <p className="text-[11px] text-slate-500">{formatDateTime(tx.createdAt)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
