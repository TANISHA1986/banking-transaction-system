import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { customerPortalApi } from '../api/customerPortalApi';
import { TransactionReceipt } from '../components/transactions/TransactionReceipt';
import { DataTable } from '../components/ui/DataTable';
import { DateRangeFilter } from '../components/ui/DateRangeFilter';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { FilterDropdown } from '../components/ui/FilterDropdown';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { SearchInput } from '../components/ui/SearchInput';
import { StatusBadge } from '../components/ui/StatusBadge';
import { formatDateTime, formatDurationMs, formatINR } from '../utils/formatters';

const TYPE_OPTIONS = [
  { value: 'DEPOSIT', label: 'DEPOSIT' },
  { value: 'WITHDRAWAL', label: 'WITHDRAWAL' },
  { value: 'TRANSFER', label: 'TRANSFER' },
];

const STATUS_OPTIONS = [
  { value: 'SUCCESS', label: 'SUCCESS' },
  { value: 'FAILED', label: 'FAILED' },
  { value: 'REJECTED', label: 'REJECTED' },
];

export function CustomerTransactionsPage() {
  const [searchParams] = useSearchParams();
  const urlSearch = searchParams.get('search') || '';
  const urlAccountId = searchParams.get('accountId') || '';
  const urlSignature = `${urlSearch}\0${urlAccountId}`;

  const [accounts, setAccounts] = useState([]);
  const [lastUrlSignature, setLastUrlSignature] = useState(urlSignature);
  const [search, setSearch] = useState(urlSearch);
  const [accountId, setAccountId] = useState(urlAccountId);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  if (urlSignature !== lastUrlSignature) {
    setLastUrlSignature(urlSignature);
    setSearch(urlSearch);
    setAccountId(urlAccountId);
    setPage(0);
  }

  const [txPage, setTxPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [selectedTx, setSelectedTx] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  useEffect(() => {
    let active = true;
    customerPortalApi
      .getAccounts()
      .then((list) => {
        if (active) setAccounts(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        // Account filter falls back gracefully if accounts fail to populate
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchPageData = useCallback(
    async (targetPage = page, targetSize = size) => {
      return customerPortalApi.getTransactions({
        page: targetPage,
        size: targetSize,
        sortBy: 'createdAt',
        sortDir: 'desc',
        search: search.trim() || undefined,
        accountId: accountId || undefined,
        type: type || undefined,
        status: status || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      });
    },
    [page, size, search, accountId, type, status, fromDate, toDate]
  );

  useEffect(() => {
    let active = true;
    fetchPageData(page, size)
      .then((data) => {
        if (!active) return;
        setTxPage(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchPageData, page, size]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const data = await fetchPageData(page, size);
      setTxPage(data);
    } catch (err) {
      setError(err);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const handleClearFilters = () => {
    setSearch('');
    setAccountId('');
    setType('');
    setStatus('');
    setFromDate('');
    setToDate('');
    setPage(0);
  };

  const handleInspectRow = async (row) => {
    setSelectedTx(row);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const details = await customerPortalApi.getTransactionDetails(row.transactionId);
      setSelectedTx(details);
    } catch (err) {
      setDetailError(err);
    } finally {
      setDetailLoading(false);
    }
  };

  const accountOptions = accounts.map((a) => ({
    value: String(a.id),
    label: `${a.accountNumber} (${a.accountType})`,
  }));

  const columns = [
    {
      key: 'transactionId',
      header: 'Transaction ID',
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#0B1F3A]">
          {row.transactionId}
        </span>
      ),
    },
    {
      key: 'transactionType',
      header: 'Type',
      render: (row) => <StatusBadge status={row.transactionType} />,
    },
    {
      key: 'accounts',
      header: 'Source → Destination',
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
      render: (row) => <span className="font-semibold text-slate-900">{formatINR(row.amount)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} showDot />,
    },
    {
      key: 'durationMs',
      header: 'Latency',
      render: (row) => (
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {formatDurationMs(row.durationMs)}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Timestamp',
      render: (row) => (
        <span className="text-xs text-slate-500 tabular-nums">{formatDateTime(row.createdAt)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Transaction History"
        subtitle="Paginated statement ledger across your own BankCore accounts with instant receipt inspection."
        breadcrumbs={[
          { label: 'Customer Portal', to: '/customer/dashboard' },
          { label: 'Transaction History' },
        ]}
        actions={
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={loading || refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {/* Search & Filter Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="xl:col-span-2">
            <span className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Search ID / Narrative
            </span>
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(0);
              }}
              placeholder="Search transaction ID or description..."
              ariaLabel="Search customer transactions"
            />
          </div>

          <FilterDropdown
            label="My Account"
            value={accountId}
            onChange={(val) => {
              setAccountId(val);
              setPage(0);
            }}
            options={accountOptions}
            allLabel="All My Accounts"
          />

          <FilterDropdown
            label="Type"
            value={type}
            onChange={(val) => {
              setType(val);
              setPage(0);
            }}
            options={TYPE_OPTIONS}
            allLabel="All Types"
          />

          <FilterDropdown
            label="Status"
            value={status}
            onChange={(val) => {
              setStatus(val);
              setPage(0);
            }}
            options={STATUS_OPTIONS}
            allLabel="All Statuses"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <DateRangeFilter
            fromDate={fromDate}
            toDate={toDate}
            onFromDateChange={(val) => {
              setFromDate(val);
              setPage(0);
            }}
            onToDateChange={(val) => {
              setToDate(val);
              setPage(0);
            }}
            onClear={() => {
              setFromDate('');
              setToDate('');
              setPage(0);
            }}
          />

          <button
            type="button"
            onClick={handleClearFilters}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All Filters
          </button>
        </div>
      </section>

      {loading && <LoadingSkeleton variant="table" count={6} />}

      {!loading && error && (
        <ErrorState
          title="Unable to load your transaction history"
          error={error}
          onRetry={handleManualRefresh}
        />
      )}

      {!loading && !error && (
        <>
          <DataTable
            columns={columns}
            data={txPage?.content || []}
            rowKey="id"
            onRowClick={handleInspectRow}
            emptyState={
              <EmptyState
                title="No matching transactions"
                description="Try clearing search filters or execute a deposit, withdrawal, or transfer."
              />
            }
          />

          <Pagination
            page={txPage?.page ?? 0}
            size={txPage?.size ?? size}
            totalElements={txPage?.totalElements ?? 0}
            totalPages={txPage?.totalPages ?? 0}
            first={Boolean(txPage?.first)}
            last={Boolean(txPage?.last)}
            onPageChange={setPage}
            onSizeChange={(newSize) => {
              setSize(newSize);
              setPage(0);
            }}
          />
        </>
      )}

      <Drawer
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title="Transaction Receipt"
        subtitle={selectedTx?.transactionId}
      >
        {detailLoading && <LoadingSkeleton variant="table" count={4} />}
        {!detailLoading && detailError && (
          <ErrorState title="Could not load transaction details" error={detailError} />
        )}
        {!detailLoading && !detailError && selectedTx && (
          <TransactionReceipt transaction={selectedTx} />
        )}
      </Drawer>
    </div>
  );
}
