import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Layers, ListOrdered, RefreshCw } from 'lucide-react';
import { transactionsApi } from '../api/transactionsApi';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchInput } from '../components/ui/SearchInput';
import { FilterDropdown } from '../components/ui/FilterDropdown';
import { DateRangeFilter } from '../components/ui/DateRangeFilter';
import { DataTable } from '../components/ui/DataTable';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { TransactionReceipt } from '../components/transactions/TransactionReceipt';
import { BatchExecutionModal } from '../components/transactions/BatchExecutionModal';
import { exportRowsToCsv } from '../utils/exportCsv';
import {
  formatDateTime,
  formatDurationMs,
  formatINR,
} from '../utils/formatters';

export function TransactionsPage() {
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [batchOpen, setBatchOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  useEffect(() => {
    const paramSearch = searchParams.get('search') || '';
    if (paramSearch !== searchInput) {
      setSearchInput(paramSearch);
      setDebouncedSearch(paramSearch);
      setPage(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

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
        size,
        sortBy,
        sortDir,
        search: debouncedSearch,
        type: typeFilter,
        status: statusFilter,
        fromDate,
        toDate,
      });
      setPagedData(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, size, sortBy, sortDir, debouncedSearch, typeFilter, statusFilter, fromDate, toDate]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const openDetails = async (row) => {
    setSelectedTx(row);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const full = await transactionsApi.getTransactionDetails(row.transactionId);
      setSelectedTx(full);
    } catch (err) {
      setDetailError(err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExportCsv = () => {
    const rows = pagedData?.content || [];
    exportRowsToCsv(
      `bankcore-transactions-page-${page + 1}.csv`,
      [
        { header: 'Transaction ID', key: 'transactionId' },
        { header: 'Type', key: 'transactionType' },
        { header: 'Status', key: 'status' },
        { header: 'Amount', key: 'amount' },
        { header: 'Source Account', key: 'sourceAccountNumber' },
        { header: 'Destination Account', key: 'destinationAccountNumber' },
        { header: 'Thread', key: 'threadName' },
        { header: 'Duration (ms)', key: 'durationMs' },
        { header: 'Created At', key: 'createdAt' },
      ],
      rows
    );
  };

  const columns = [
    {
      key: 'transactionId',
      header: 'Transaction ID',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{row.transactionId}</p>
          {row.description && (
            <p className="max-w-[220px] truncate text-[11px] text-slate-500">
              {row.description}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'transactionType',
      header: 'Type',
      render: (row) => <StatusBadge status={row.transactionType} />,
    },
    {
      key: 'accounts',
      header: 'Account Flow',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600">
          {row.sourceAccountNumber || 'EXT'} → {row.destinationAccountNumber || 'EXT'}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      numeric: true,
      render: (row) => (
        <span className="font-semibold text-slate-900">{formatINR(row.amount)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} showDot />,
    },
    {
      key: 'threadName',
      header: 'Worker / Duration',
      render: (row) => (
        <div className="text-xs text-slate-600 tabular-nums">
          <p className="font-mono text-[11px]">{row.threadName || '—'}</p>
          <p className="text-[11px] text-slate-400">{formatDurationMs(row.durationMs)}</p>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Timestamp',
      numeric: true,
      render: (row) => (
        <span className="text-xs text-slate-500">{formatDateTime(row.createdAt)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaction Ledger"
        subtitle="Search across all deposits, withdrawals, transfers, worker audits, and dispatch concurrent batches."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Transaction Management' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!pagedData?.content?.length}
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Page CSV
            </button>
            <button
              type="button"
              onClick={loadTransactions}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setBatchOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-xs font-medium text-white shadow-xs hover:bg-[#132B4C]"
            >
              <Layers className="h-3.5 w-3.5 text-[#C59B27]" />
              Run Batch
            </button>
          </div>
        }
      />

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search TXN ID, account number, or narrative..."
            className="w-full lg:max-w-sm"
          />

          <div className="flex flex-wrap items-end gap-2.5">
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
            <FilterDropdown
              label="Sort By"
              value={sortBy}
              onChange={(val) => {
                setSortBy(val || 'createdAt');
                setPage(0);
              }}
              allLabel="Created Time"
              options={[
                { value: 'amount', label: 'Amount' },
                { value: 'status', label: 'Status' },
                { value: 'transactionType', label: 'Type' },
                { value: 'id', label: 'ID' },
              ]}
            />
            <FilterDropdown
              label="Order"
              value={sortDir}
              onChange={(val) => {
                setSortDir(val || 'desc');
                setPage(0);
              }}
              allLabel="Newest First"
              options={[{ value: 'asc', label: 'Ascending' }]}
            />
          </div>
        </div>

        <DateRangeFilter
          fromDate={fromDate}
          toDate={toDate}
          onFromDateChange={(d) => {
            setFromDate(d);
            setPage(0);
          }}
          onToDateChange={(d) => {
            setToDate(d);
            setPage(0);
          }}
          onClear={() => {
            setFromDate('');
            setToDate('');
            setPage(0);
          }}
        />
      </div>

      {loading && <LoadingSkeleton variant="table" count={8} />}

      {!loading && error && (
        <ErrorState title="Unable to load transactions" error={error} onRetry={loadTransactions} />
      )}

      {!loading && !error && pagedData && (
        <>
          <DataTable
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            onRowClick={openDetails}
            emptyState={
              <EmptyState
                icon={ListOrdered}
                title="No transactions found"
                description="Adjust your search term, status filter, or date window."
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

      <BatchExecutionModal
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        onCompleted={loadTransactions}
      />

      <Drawer
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title="Transaction Audit Inspection"
        subtitle={selectedTx?.transactionId}
      >
        {detailLoading && <LoadingSkeleton variant="table" count={4} />}
        {!detailLoading && detailError && (
          <div className="mb-4">
            <ErrorState title="Could not load audit trail" error={detailError} />
          </div>
        )}
        {!detailLoading && selectedTx && <TransactionReceipt transaction={selectedTx} />}
      </Drawer>
    </div>
  );
}
