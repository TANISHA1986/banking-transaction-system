import { useCallback, useEffect, useState } from 'react';
import { CreditCard, Plus, RefreshCw } from 'lucide-react';
import { accountsApi } from '../../api/accountsApi';
import { useToast } from '../../context/ToastContext';
import { SearchInput } from '../ui/SearchInput';
import { FilterDropdown } from '../ui/FilterDropdown';
import { DataTable } from '../ui/DataTable';
import { Pagination } from '../ui/Pagination';
import { ConfirmationDialog } from '../ui/ConfirmationDialog';
import { StatusBadge } from '../ui/StatusBadge';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { OpenAccountModal } from '../accounts/OpenAccountModal';
import { formatDateTime, formatINR } from '../../utils/formatters';

export function AdminAccountsSection({ onDataChanged }) {
  const { addToast } = useToast();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(0);

  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [openModal, setOpenModal] = useState(false);
  const [pendingStatus, setPendingStatus] = useState(null);
  const [updating, setUpdating] = useState(false);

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
        size: 10,
        sortBy: 'id',
        sortDir: 'asc',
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
  }, [page, debouncedSearch, statusFilter, typeFilter]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const confirmStatusChange = async () => {
    if (!pendingStatus) return;
    setUpdating(true);
    try {
      const updated = await accountsApi.updateAccountStatus(
        pendingStatus.account.id,
        pendingStatus.nextStatus
      );
      addToast({
        type: 'success',
        title: 'Account Status Updated',
        message: `${updated.accountNumber} changed to ${updated.status}.`,
      });
      setPendingStatus(null);
      await loadAccounts();
      onDataChanged?.();
    } catch (err) {
      addToast({ type: 'error', title: 'Update Failed', message: err.message });
    } finally {
      setUpdating(false);
    }
  };

  const columns = [
    {
      key: 'accountNumber',
      header: 'Account',
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{r.accountNumber}</p>
          <p className="text-[11px] text-slate-500">Customer: {r.customerName} (#{r.customerId})</p>
        </div>
      ),
    },
    { key: 'accountType', header: 'Type', render: (r) => <StatusBadge status={r.accountType} /> },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      numeric: true,
      render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.balance)}</span>,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} showDot /> },
    {
      key: 'createdAt',
      header: 'Opened',
      numeric: true,
      render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</span>,
    },
    {
      key: 'actions',
      header: 'Admin Action',
      align: 'right',
      render: (r) => (
        <div className="inline-flex gap-1.5">
          {r.status !== 'ACTIVE' && (
            <button
              type="button"
              onClick={() => setPendingStatus({ account: r, nextStatus: 'ACTIVE' })}
              className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              Activate
            </button>
          )}
          {r.status !== 'FROZEN' && (
            <button
              type="button"
              onClick={() => setPendingStatus({ account: r, nextStatus: 'FROZEN' })}
              className="rounded border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100"
            >
              Freeze
            </button>
          )}
          {r.status !== 'INACTIVE' && (
            <button
              type="button"
              onClick={() => setPendingStatus({ account: r, nextStatus: 'INACTIVE' })}
              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Deactivate
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-end lg:justify-between">
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search account number or customer name..."
          className="w-full lg:max-w-sm"
        />
        <div className="flex flex-wrap items-end gap-2">
          <FilterDropdown
            label="Type"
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
          <button
            type="button"
            onClick={loadAccounts}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setOpenModal(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white hover:bg-[#132B4C]"
          >
            <Plus className="h-3.5 w-3.5 text-[#C59B27]" />
            Open Account
          </button>
        </div>
      </div>

      {loading && <LoadingSkeleton variant="table" count={5} />}
      {!loading && error && <ErrorState title="Failed to load accounts" error={error} onRetry={loadAccounts} />}
      {!loading && !error && pagedData && (
        <>
          <DataTable
            compact
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            emptyState={<EmptyState icon={CreditCard} title="No accounts found" description="No accounts matched the current filters." />}
          />
          <Pagination
            page={pagedData.page}
            size={pagedData.size}
            totalElements={pagedData.totalElements}
            totalPages={pagedData.totalPages}
            first={pagedData.first}
            last={pagedData.last}
            onPageChange={setPage}
          />
        </>
      )}

      <OpenAccountModal
        open={openModal}
        onClose={() => setOpenModal(false)}
        onCreated={async () => {
          await loadAccounts();
          onDataChanged?.();
        }}
      />

      <ConfirmationDialog
        open={Boolean(pendingStatus)}
        onClose={() => setPendingStatus(null)}
        onConfirm={confirmStatusChange}
        loading={updating}
        variant={pendingStatus?.nextStatus === 'ACTIVE' ? 'navy' : 'danger'}
        title={`Set Account Status to ${pendingStatus?.nextStatus || ''}`}
        message={
          pendingStatus
            ? `Change status of ${pendingStatus.account.accountNumber} (${pendingStatus.account.customerName}) to ${pendingStatus.nextStatus}?`
            : ''
        }
        confirmLabel={`Confirm ${pendingStatus?.nextStatus || ''}`}
      />
    </div>
  );
}
