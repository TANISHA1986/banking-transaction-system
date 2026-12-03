import { useCallback, useEffect, useState } from 'react';
import { ListOrdered, RefreshCw } from 'lucide-react';
import { transactionsApi } from '../../api/transactionsApi';
import { SearchInput } from '../ui/SearchInput';
import { FilterDropdown } from '../ui/FilterDropdown';
import { DataTable } from '../ui/DataTable';
import { Pagination } from '../ui/Pagination';
import { Drawer } from '../ui/Drawer';
import { StatusBadge } from '../ui/StatusBadge';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { TransactionReceipt } from '../transactions/TransactionReceipt';
import { formatDateTime, formatDurationMs, formatINR } from '../../utils/formatters';

export function AdminTransactionsSection() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(0);

  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedTx, setSelectedTx] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await transactionsApi.searchTransactions({
        page,
        size: 10,
        sortBy: 'createdAt',
        sortDir: 'desc',
        search: debouncedSearch,
        type: typeFilter,
        status: statusFilter,
      });
      setPagedData(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, typeFilter, statusFilter]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const openDetails = async (row) => {
    setSelectedTx(row);
    setDetailLoading(true);
    try {
      const detail = await transactionsApi.getTransactionDetails(row.transactionId);
      setSelectedTx(detail);
    } catch {
      // keep fallback row
    } finally {
      setDetailLoading(false);
    }
  };

  const columns = [
    {
      key: 'transactionId',
      header: 'Transaction ID',
      render: (r) => <span className="font-mono text-xs font-semibold text-[#0B1F3A]">{r.transactionId}</span>,
    },
    { key: 'transactionType', header: 'Type', render: (r) => <StatusBadge status={r.transactionType} /> },
    {
      key: 'accounts',
      header: 'Flow',
      render: (r) => (
        <span className="font-mono text-xs text-slate-600">
          {r.sourceAccountNumber || 'EXT'} → {r.destinationAccountNumber || 'EXT'}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      numeric: true,
      render: (r) => <span className="font-semibold text-slate-900">{formatINR(r.amount)}</span>,
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} showDot /> },
    {
      key: 'threadName',
      header: 'Worker / Duration',
      render: (r) => (
        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
          {r.threadName || '—'} · {formatDurationMs(r.durationMs)}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Timestamp',
      numeric: true,
      render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-end lg:justify-between">
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search TXN ID, account number, or narrative..."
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
              { value: 'DEPOSIT', label: 'DEPOSIT' },
              { value: 'WITHDRAWAL', label: 'WITHDRAWAL' },
              { value: 'TRANSFER', label: 'TRANSFER' },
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
              { value: 'SUCCESS', label: 'SUCCESS' },
              { value: 'FAILED', label: 'FAILED' },
              { value: 'REJECTED', label: 'REJECTED' },
            ]}
          />
          <button
            type="button"
            onClick={loadTransactions}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {loading && <LoadingSkeleton variant="table" count={5} />}
      {!loading && error && (
        <ErrorState title="Unable to load transaction monitor" error={error} onRetry={loadTransactions} />
      )}
      {!loading && !error && pagedData && (
        <>
          <DataTable
            compact
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            onRowClick={openDetails}
            emptyState={<EmptyState icon={ListOrdered} title="No transactions matched" description="Adjust filters or search query." />}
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

      <Drawer
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title="Transaction Audit Inspection"
        subtitle={selectedTx?.transactionId}
      >
        {detailLoading ? <LoadingSkeleton variant="table" count={4} /> : <TransactionReceipt transaction={selectedTx} />}
      </Drawer>
    </div>
  );
}
