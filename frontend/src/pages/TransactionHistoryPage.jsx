import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, Download, RefreshCw } from 'lucide-react';
import { accountsApi } from '../api/accountsApi';
import { customersApi } from '../api/customersApi';
import { transactionsApi } from '../api/transactionsApi';
import { PageHeader } from '../components/ui/PageHeader';
import { FilterDropdown } from '../components/ui/FilterDropdown';
import { DataTable } from '../components/ui/DataTable';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { TransactionReceipt } from '../components/transactions/TransactionReceipt';
import { exportRowsToCsv } from '../utils/exportCsv';
import { formatDateTime, formatINR } from '../utils/formatters';

export function TransactionHistoryPage() {
  const [searchParams] = useSearchParams();
  const initialAcct = searchParams.get('accountId') || '';
  const initialCust = searchParams.get('customerId') || '';

  const [scope, setScope] = useState(initialCust && !initialAcct ? 'customer' : 'account');
  const [selectedAccountId, setSelectedAccountId] = useState(initialAcct);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCust);

  const [accounts, setAccounts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [catalogError, setCatalogError] = useState(null);

  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [selectedTx, setSelectedTx] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    Promise.all([
      accountsApi.getAccounts({ page: 0, size: 100, sortBy: 'id', sortDir: 'asc' }),
      customersApi.getAllCustomers(),
    ])
      .then(([acctPage, custList]) => {
        const acctItems = acctPage?.content || [];
        const custItems = custList || [];
        setAccounts(acctItems);
        setCustomers(custItems);
        if (!initialAcct && !initialCust && acctItems.length > 0) {
          setSelectedAccountId(String(acctItems[0].id));
        }
      })
      .catch((err) => setCatalogError(err));
  }, [initialAcct, initialCust]);

  const activeId = scope === 'account' ? selectedAccountId : selectedCustomerId;

  const loadHistory = useCallback(async () => {
    if (!activeId) {
      setPagedData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data =
        scope === 'account'
          ? await transactionsApi.getTransactionsByAccount(activeId, { page, size, sortBy: 'createdAt', sortDir })
          : await transactionsApi.getTransactionsByCustomer(activeId, { page, size, sortBy: 'createdAt', sortDir });
      setPagedData(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [scope, activeId, page, size, sortDir]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const openReceipt = async (row) => {
    setSelectedTx(row);
    setDetailLoading(true);
    try {
      const detail = await transactionsApi.getTransactionDetails(row.transactionId);
      setSelectedTx(detail);
    } catch {
      // Keep summary row if detail endpoint fails
    } finally {
      setDetailLoading(false);
    }
  };

  const columns = [
    {
      key: 'transactionId',
      header: 'Transaction ID',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{row.transactionId}</p>
          {row.description && (
            <p className="max-w-[220px] truncate text-[11px] text-slate-500">{row.description}</p>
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
      key: 'createdAt',
      header: 'Timestamp',
      numeric: true,
      render: (row) => (
        <span className="text-xs text-slate-500">{formatDateTime(row.createdAt)}</span>
      ),
    },
  ];

  const handleExport = () => {
    exportRowsToCsv(
      `bankcore-${scope}-${activeId}-history.csv`,
      [
        { header: 'Transaction ID', key: 'transactionId' },
        { header: 'Type', key: 'transactionType' },
        { header: 'Amount', key: 'amount' },
        { header: 'Status', key: 'status' },
        { header: 'Source Account', key: 'sourceAccountNumber' },
        { header: 'Destination Account', key: 'destinationAccountNumber' },
        { header: 'Description', key: 'description' },
        { header: 'Timestamp', key: 'createdAt' },
      ],
      pagedData?.content || []
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transaction History"
        subtitle="Account-level and customer-level statement timelines synchronized with the ledger."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Transaction History' }]}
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
              disabled={!activeId}
              onClick={loadHistory}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white hover:bg-[#132B4C] disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      {catalogError && (
        <ErrorState title="Unable to load account/customer directory" error={catalogError} />
      )}

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Statement Scope
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setScope('account');
                  setPage(0);
                }}
                className={`rounded-md px-3 py-1.5 font-medium ${
                  scope === 'account' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'
                }`}
              >
                By Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope('customer');
                  setPage(0);
                }}
                className={`rounded-md px-3 py-1.5 font-medium ${
                  scope === 'customer' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'
                }`}
              >
                By Customer
              </button>
            </div>
          </div>

          {scope === 'account' ? (
            <label className="inline-flex min-w-[280px] flex-col gap-1">
              <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Select Account
              </span>
              <select
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  setPage(0);
                }}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-[#0B1F3A] focus:outline-none"
              >
                <option value="">Choose account...</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    #{a.id} · {a.accountNumber} — {a.customerName} ({formatINR(a.balance)})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="inline-flex min-w-[280px] flex-col gap-1">
              <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Select Customer
              </span>
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  setPage(0);
                }}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-[#0B1F3A] focus:outline-none"
              >
                <option value="">Choose customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.id} · {c.fullName} ({c.email})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <FilterDropdown
          label="Chronological Order"
          value={sortDir}
          onChange={(val) => {
            setSortDir(val || 'desc');
            setPage(0);
          }}
          allLabel="Newest First"
          options={[{ value: 'asc', label: 'Oldest First' }]}
        />
      </div>

      {!activeId && !loading && (
        <EmptyState
          icon={Clock}
          title={`Select a ${scope} to inspect history`}
          description={`Choose any ${scope} from the selector above to load its chronological statement.`}
        />
      )}

      {loading && <LoadingSkeleton variant="table" count={6} />}

      {!loading && error && (
        <ErrorState title="Unable to fetch statement history" error={error} onRetry={loadHistory} />
      )}

      {!loading && !error && activeId && pagedData && (
        <>
          <DataTable
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            onRowClick={openReceipt}
            emptyState={
              <EmptyState
                icon={Clock}
                title="No transactions recorded"
                description={`This ${scope} currently has zero recorded ledger transactions.`}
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
        title="Statement Entry Receipt"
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
