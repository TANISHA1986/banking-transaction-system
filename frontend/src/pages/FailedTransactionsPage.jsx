import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, RefreshCw } from 'lucide-react';
import { transactionsApi } from '../api/transactionsApi';
import { reportsApi } from '../api/reportsApi';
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
import { exportRowsToCsv } from '../utils/exportCsv';
import { formatCount, formatDateTime, formatDurationMs, formatINR } from '../utils/formatters';

export function FailedTransactionsPage() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  const [pagedData, setPagedData] = useState(null);
  const [reasonSummary, setReasonSummary] = useState([]);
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

  const loadFailures = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [paged, summary] = await Promise.all([
        transactionsApi.searchFailedTransactions({
          page,
          size,
          sortDir,
          errorCategory: categoryFilter,
          search: debouncedSearch,
          fromDate,
          toDate,
        }),
        reportsApi.getFailedByReason().catch(() => []),
      ]);
      setPagedData(paged);
      setReasonSummary(summary || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, size, sortDir, categoryFilter, debouncedSearch, fromDate, toDate]);

  useEffect(() => {
    loadFailures();
  }, [loadFailures]);

  const inspectFailure = async (row) => {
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

  const uniqueCategories = Array.from(
    new Set([
      'INSUFFICIENT_BALANCE',
      'INACTIVE_ACCOUNT',
      'DUPLICATE_TRANSACTION',
      'INVALID_TRANSACTION',
      'ACCOUNT_NOT_FOUND',
      ...reasonSummary.map((r) => r.errorCategory).filter(Boolean),
    ])
  );

  const columns = [
    {
      key: 'transactionId',
      header: 'Transaction ID',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.transactionId}</p>
          <p className="text-[11px] text-slate-500">
            {row.sourceAccountNumber || 'EXT'} → {row.destinationAccountNumber || 'EXT'}
          </p>
        </div>
      ),
    },
    {
      key: 'transactionType',
      header: 'Type',
      render: (row) => <StatusBadge status={row.transactionType} />,
    },
    {
      key: 'errorCategory',
      header: 'Category',
      render: (row) => (
        <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-[11px] font-medium text-red-700">
          {row.errorCategory}
        </span>
      ),
    },
    {
      key: 'failureReason',
      header: 'Failure Reason',
      render: (row) => (
        <span className="block max-w-xs truncate text-xs text-slate-700" title={row.failureReason}>
          {row.failureReason}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Attempted',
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
      key: 'failedAt',
      header: 'Worker / Failed At',
      render: (row) => (
        <div className="text-xs text-slate-500 tabular-nums">
          <p className="font-mono text-[11px] text-slate-700">
            {row.threadName || '—'} · {formatDurationMs(row.durationMs)}
          </p>
          <p>{formatDateTime(row.failedAt)}</p>
        </div>
      ),
    },
  ];

  const handleExport = () => {
    exportRowsToCsv(
      `bankcore-failed-transactions-page-${page + 1}.csv`,
      [
        { header: 'Transaction ID', key: 'transactionId' },
        { header: 'Type', key: 'transactionType' },
        { header: 'Status', key: 'status' },
        { header: 'Error Category', key: 'errorCategory' },
        { header: 'Failure Reason', key: 'failureReason' },
        { header: 'Attempted Amount', key: 'amount' },
        { header: 'Thread', key: 'threadName' },
        { header: 'Failed At', key: 'failedAt' },
      ],
      pagedData?.content || []
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Failed & Rejected Transactions"
        subtitle="Forensic view of failed_transactions committed independently via REQUIRES_NEW isolation."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Failed Transactions' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!pagedData?.content?.length}
              onClick={handleExport}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={loadFailures}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white hover:bg-[#132B4C]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      {reasonSummary.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {reasonSummary.slice(0, 4).map((item, idx) => (
            <button
              key={`${item.errorCategory}-${idx}`}
              type="button"
              onClick={() => {
                setCategoryFilter((prev) =>
                  prev === item.errorCategory ? '' : item.errorCategory
                );
                setPage(0);
              }}
              className={`rounded-xl border p-4 text-left transition-all ${
                categoryFilter === item.errorCategory
                  ? 'border-[#0B1F3A] bg-[#0B1F3A]/5 ring-1 ring-[#0B1F3A]/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px] font-semibold text-red-700">
                  {item.errorCategory}
                </span>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {item.percentageOfFailures}%
                </span>
              </div>
              <p className="mt-2 text-lg font-semibold text-slate-900 tabular-nums">
                {formatCount(item.failureCount)} events
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-500">{item.failureReason}</p>
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search TXN ID, failure reason, or category..."
            className="w-full lg:max-w-sm"
          />
          <div className="flex flex-wrap items-end gap-2.5">
            <FilterDropdown
              label="Error Category"
              value={categoryFilter}
              onChange={(val) => {
                setCategoryFilter(val);
                setPage(0);
              }}
              allLabel="All Categories"
              options={uniqueCategories.map((c) => ({ value: c, label: c }))}
            />
            <FilterDropdown
              label="Order"
              value={sortDir}
              onChange={(val) => {
                setSortDir(val || 'desc');
                setPage(0);
              }}
              allLabel="Newest First"
              options={[{ value: 'asc', label: 'Oldest First' }]}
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

      {loading && <LoadingSkeleton variant="table" count={6} />}

      {!loading && error && (
        <ErrorState
          title="Unable to load failed transactions"
          error={error}
          onRetry={loadFailures}
        />
      )}

      {!loading && !error && pagedData && (
        <>
          <DataTable
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            onRowClick={inspectFailure}
            emptyState={
              <EmptyState
                icon={categoryFilter || debouncedSearch ? AlertTriangle : CheckCircle2}
                title="No failed transactions matched"
                description="No failed or rejected records match the selected filters."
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
            onSizeChange={(s) => {
              setSize(s);
              setPage(0);
            }}
          />
        </>
      )}

      <Drawer
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title="Failure Forensics & Audit Trail"
        subtitle={selectedTx?.transactionId}
      >
        {detailLoading ? (
          <LoadingSkeleton variant="table" count={4} />
        ) : (
          <TransactionReceipt transaction={selectedTx} />
        )}
      </Drawer>
    </div>
  );
}
