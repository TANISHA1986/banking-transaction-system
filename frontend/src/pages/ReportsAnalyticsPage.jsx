import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { reportsApi } from '../api/reportsApi';
import { customersApi } from '../api/customersApi';
import { transactionsApi } from '../api/transactionsApi';
import { PageHeader } from '../components/ui/PageHeader';
import { DateRangeFilter } from '../components/ui/DateRangeFilter';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { exportRowsToCsv } from '../utils/exportCsv';
import {
  formatCompactINR,
  formatCount,
  formatDateTime,
  formatDurationMs,
  formatINR,
  formatShortDate,
} from '../utils/formatters';

const REPORT_TABS = [
  { id: 'top-accounts', label: '1. Top Accounts by Volume' },
  { id: 'failed-reasons', label: '2. Failed by Reason' },
  { id: 'daily-volume', label: '3. Daily Volume by Type' },
  { id: 'high-activity', label: '4. High-Activity Accounts' },
  { id: 'customer-history', label: '5. Customer History' },
];

export function ReportsAnalyticsPage({ embedded = false }) {
  const [activeTab, setActiveTab] = useState('top-accounts');
  const [limit, setLimit] = useState(10);
  const [minTxCount, setMinTxCount] = useState(10);
  const [minTxInput, setMinTxInput] = useState('10');
  const [minTxValidationError, setMinTxValidationError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [customers, setCustomers] = useState([]);
  const [customerId, setCustomerId] = useState('');

  const [rows, setRows] = useState([]);
  const [totalFailedCount, setTotalFailedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedFailureCategory, setSelectedFailureCategory] = useState(null);
  const [drillPage, setDrillPage] = useState(0);
  const [drillData, setDrillData] = useState(null);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillError, setDrillError] = useState(null);

  useEffect(() => {
    customersApi
      .getAllCustomers()
      .then((list) => {
        const items = list || [];
        setCustomers(items);
        if (items.length > 0) {
          setCustomerId(String(items[0].id));
        }
      })
      .catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    if (activeTab === 'customer-history' && !customerId) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let data = [];
      if (activeTab === 'top-accounts') {
        data = await reportsApi.getTopAccounts(limit);
      } else if (activeTab === 'failed-reasons') {
        const res = await reportsApi.getFailedByCategory({ fromDate, toDate });
        data = res?.categories || [];
        setTotalFailedCount(res?.totalFailedTransactions ?? 0);
      } else if (activeTab === 'daily-volume') {
        data = await reportsApi.getDailyVolume({ fromDate, toDate });
      } else if (activeTab === 'high-activity') {
        data = await reportsApi.getHighActivityAccounts(minTxCount);
      } else if (activeTab === 'customer-history') {
        data = await reportsApi.getCustomerHistory(customerId);
      }
      setRows(data || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [activeTab, limit, fromDate, toDate, minTxCount, customerId]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const dailyPivot =
    activeTab === 'daily-volume'
      ? Object.values(
          rows.reduce((acc, r) => {
            const key = r.transactionDate;
            if (!acc[key]) {
              acc[key] = { date: key, DEPOSIT: 0, WITHDRAWAL: 0, TRANSFER: 0 };
            }
            acc[key][r.transactionType] = Number(r.totalAmount || 0);
            return acc;
          }, {})
        )
      : [];

  const handleHighActivityApply = async (e) => {
    e.preventDefault();
    const trimmed = String(minTxInput ?? '').trim();
    if (!trimmed) {
      setMinTxValidationError('Please enter a positive whole number for minimum successful transactions.');
      return;
    }
    if (!/^-?\d+$/.test(trimmed)) {
      setMinTxValidationError('Enter a valid positive whole number (decimals or letters are not allowed).');
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      setMinTxValidationError('Minimum successful transactions must be a positive whole number greater than 0.');
      return;
    }
    if (parsed > 1000000) {
      setMinTxValidationError('Maximum threshold is 1,000,000 transactions.');
      return;
    }
    setMinTxValidationError('');
    if (parsed === minTxCount) {
      await loadReport();
    } else {
      setMinTxCount(parsed);
    }
  };

  const loadCategoryFailures = useCallback(
    async (category, nextPage = 0) => {
      if (!category) return;
      setDrillLoading(true);
      setDrillError(null);
      try {
        const res = await transactionsApi.searchFailedTransactions({
          page: nextPage,
          size: 8,
          sortDir: 'desc',
          errorCategory: category,
          fromDate,
          toDate,
        });
        setDrillData(res);
      } catch (err) {
        setDrillError(err);
      } finally {
        setDrillLoading(false);
      }
    },
    [fromDate, toDate]
  );

  const handleOpenFailureCategory = (category) => {
    setSelectedFailureCategory(category);
    setDrillPage(0);
    setDrillData(null);
    loadCategoryFailures(category, 0);
  };

  const handleDrillPageChange = (nextPage) => {
    setDrillPage(nextPage);
    loadCategoryFailures(selectedFailureCategory, nextPage);
  };

  const getColumns = () => {
    if (activeTab === 'top-accounts') {
      return [
        {
          key: 'accountNumber',
          header: 'Account',
          render: (r) => (
            <div>
              <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{r.accountNumber}</p>
              <p className="text-[11px] text-slate-500">{r.customerName}</p>
            </div>
          ),
        },
        { key: 'accountType', header: 'Type', render: (r) => <StatusBadge status={r.accountType} /> },
        { key: 'accountStatus', header: 'Status', render: (r) => <StatusBadge status={r.accountStatus} showDot /> },
        {
          key: 'currentBalance',
          header: 'Balance',
          align: 'right',
          numeric: true,
          render: (r) => formatINR(r.currentBalance),
        },
        {
          key: 'totalTransactions',
          header: 'Settled Txns',
          align: 'right',
          numeric: true,
          render: (r) => formatCount(r.totalTransactions),
        },
        {
          key: 'totalMonetaryVolume',
          header: 'Total Volume',
          align: 'right',
          numeric: true,
          render: (r) => <span className="font-semibold text-[#0B1F3A]">{formatINR(r.totalMonetaryVolume)}</span>,
        },
      ];
    }

    if (activeTab === 'failed-reasons') {
      return [
        {
          key: 'errorCategory',
          header: 'Failure Category',
          render: (r) => (
            <span className="rounded bg-red-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-700">
              {r.errorCategory}
            </span>
          ),
        },
        {
          key: 'transactionCount',
          header: 'Transaction Count',
          align: 'right',
          numeric: true,
          render: (r) => <span className="font-semibold text-slate-900">{formatCount(r.transactionCount)}</span>,
        },
        {
          key: 'attemptedAmount',
          header: 'Attempted INR',
          align: 'right',
          numeric: true,
          render: (r) => formatINR(r.attemptedAmount),
        },
        {
          key: 'percentageOfFailures',
          header: 'Share',
          align: 'right',
          numeric: true,
          render: (r) => `${r.percentageOfFailures ?? 0}%`,
        },
        {
          key: 'inspect',
          header: 'Drill-Down',
          align: 'right',
          render: (r) => (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenFailureCategory(r.errorCategory);
              }}
              className="text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18] hover:underline"
            >
              View Transactions →
            </button>
          ),
        },
      ];
    }

    if (activeTab === 'daily-volume') {
      return [
        {
          key: 'transactionDate',
          header: 'Date',
          numeric: true,
          render: (r) => formatShortDate(r.transactionDate),
        },
        {
          key: 'transactionType',
          header: 'Type',
          render: (r) => <StatusBadge status={r.transactionType} />,
        },
        {
          key: 'transactionCount',
          header: 'Txns',
          align: 'right',
          numeric: true,
          render: (r) => formatCount(r.transactionCount),
        },
        {
          key: 'totalAmount',
          header: 'Total Volume',
          align: 'right',
          numeric: true,
          render: (r) => <span className="font-semibold text-[#0B1F3A]">{formatINR(r.totalAmount)}</span>,
        },
        {
          key: 'averageAmount',
          header: 'Average',
          align: 'right',
          numeric: true,
          render: (r) => formatINR(r.averageAmount),
        },
        {
          key: 'maxAmount',
          header: 'Peak',
          align: 'right',
          numeric: true,
          render: (r) => formatINR(r.maxAmount),
        },
      ];
    }

    if (activeTab === 'high-activity') {
      return [
        {
          key: 'accountNumber',
          header: 'Account',
          render: (r) => (
            <div>
              <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{r.accountNumber}</p>
              <p className="text-[11px] text-slate-500">{r.customerName} ({r.customerEmail})</p>
            </div>
          ),
        },
        { key: 'accountType', header: 'Type', render: (r) => <StatusBadge status={r.accountType} /> },
        {
          key: 'currentBalance',
          header: 'Current Balance',
          align: 'right',
          numeric: true,
          render: (r) => formatINR(r.currentBalance),
        },
        {
          key: 'transactionCount',
          header: 'Successful Txns',
          align: 'right',
          numeric: true,
          render: (r) => <span className="font-semibold text-emerald-700">{formatCount(r.transactionCount)}</span>,
        },
        {
          key: 'totalAmountTransacted',
          header: 'Total Transacted',
          align: 'right',
          numeric: true,
          render: (r) => <span className="font-semibold">{formatINR(r.totalAmountTransacted)}</span>,
        },
      ];
    }

    return [
      {
        key: 'transactionId',
        header: 'Transaction ID',
        render: (r) => (
          <div>
            <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{r.transactionId}</p>
            <p className="text-[11px] text-slate-500">{r.description || '—'}</p>
          </div>
        ),
      },
      { key: 'transactionType', header: 'Type', render: (r) => <StatusBadge status={r.transactionType} /> },
      {
        key: 'accounts',
        header: 'Account Flow',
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
        render: (r) => <span className="font-semibold">{formatINR(r.amount)}</span>,
      },
      { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} showDot /> },
      {
        key: 'processedByThread',
        header: 'Worker / Duration',
        render: (r) => (
          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
            {r.processedByThread || '—'} · {formatDurationMs(r.processingDurationMs)}
          </span>
        ),
      },
      {
        key: 'transactionTimestamp',
        header: 'Timestamp',
        numeric: true,
        render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.transactionTimestamp)}</span>,
      },
    ];
  };

  const handleExport = () => {
    const cols = getColumns().map((c) => ({ header: c.header, key: c.key }));
    exportRowsToCsv(`bankcore-report-${activeTab}.csv`, cols, rows);
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <PageHeader
          title="SQL Reports & Analytics"
          subtitle="Direct PostgreSQL analytical queries powering operational volume, failure intelligence, and customer audits."
          breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Reports & Analytics' }]}
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={rows.length === 0}
                onClick={handleExport}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={loadReport}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white hover:bg-[#132B4C]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Run Query
              </button>
            </div>
          }
        />
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Parameters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        {activeTab === 'top-accounts' && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold">Top N Accounts:</span>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
            >
              {[5, 10, 25, 50].map((n) => (
                <option key={n} value={n}>
                  Top {n}
                </option>
              ))}
            </select>
          </label>
        )}

        {activeTab === 'failed-reasons' && (
          <div className="flex flex-wrap items-center gap-3">
            <DateRangeFilter
              fromDate={fromDate}
              toDate={toDate}
              onFromDateChange={setFromDate}
              onToDateChange={setToDate}
              onClear={() => {
                setFromDate('');
                setToDate('');
              }}
            />
            <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800 tabular-nums">
              Total Failed Transactions: {formatCount(totalFailedCount)}
            </span>
          </div>
        )}

        {activeTab === 'daily-volume' && (
          <DateRangeFilter
            fromDate={fromDate}
            toDate={toDate}
            onFromDateChange={setFromDate}
            onToDateChange={setToDate}
            onClear={() => {
              setFromDate('');
              setToDate('');
            }}
          />
        )}

        {activeTab === 'high-activity' && (
          <form onSubmit={handleHighActivityApply} className="space-y-1.5" noValidate>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
              <label htmlFor="min-tx-threshold" className="font-semibold">
                Minimum Successful Transactions:
              </label>
              <input
                id="min-tx-threshold"
                type="text"
                inputMode="numeric"
                value={minTxInput}
                onChange={(e) => {
                  setMinTxInput(e.target.value);
                  if (minTxValidationError) setMinTxValidationError('');
                }}
                placeholder="e.g. 10, 15, 25, 50"
                aria-invalid={Boolean(minTxValidationError)}
                className="h-8 w-40 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 tabular-nums focus:border-[#0B1F3A] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-8 items-center rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-semibold text-white hover:bg-[#132B4C]"
              >
                Apply
              </button>
              <span className="text-[11px] text-slate-400">
                Showing accounts with &gt; {formatCount(minTxCount)} settled transactions (1–1,000,000)
              </span>
            </div>
            {minTxValidationError && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {minTxValidationError}
              </p>
            )}
          </form>
        )}

        {activeTab === 'customer-history' && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold">Customer:</span>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="h-8 min-w-[260px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
            >
              <option value="">Select customer...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} — {c.fullName} ({c.email})
                </option>
              ))}
            </select>
          </label>
        )}

        <span className="text-xs font-medium text-slate-500 tabular-nums">
          {formatCount(rows.length)} row(s) returned
        </span>
      </div>

      {loading && (
        <div className="space-y-5">
          <LoadingSkeleton variant="chart" />
          <LoadingSkeleton variant="table" count={5} />
        </div>
      )}

      {!loading && error && (
        <ErrorState title="Unable to execute analytical report" error={error} onRetry={loadReport} />
      )}

      {!loading && !error && (
        <>
          {rows.length > 0 && activeTab === 'top-accounts' && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Monetary Volume by Account
              </h2>
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={rows.map((r) => ({
                      ...r,
                      volumeNum: Number(r.totalMonetaryVolume || 0),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="accountNumber" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: '#64748B' }} width={64} />
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Bar dataKey="volumeNum" name="Total Volume" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {rows.length > 0 && activeTab === 'daily-volume' && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Daily Settled INR Volume by Operation Type
              </h2>
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyPivot}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatShortDate} tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 11, fill: '#64748B' }} width={64} />
                    <Tooltip formatter={(val) => formatINR(val)} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="DEPOSIT" name="Deposits" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="TRANSFER" name="Transfers" fill="#C59B27" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="WITHDRAWAL" name="Withdrawals" fill="#64748B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {rows.length > 0 && activeTab === 'failed-reasons' && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Failed Transactions by Category
                </h2>
                <span className="text-xs font-medium text-slate-500">
                  Click a bar or table row to inspect matching records
                </span>
              </div>
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={rows.map((r) => ({
                      category: r.errorCategory,
                      count: Number(r.transactionCount || 0),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} width={44} />
                    <Tooltip formatter={(val) => [formatCount(val), 'Failed Transactions']} />
                    <Bar
                      dataKey="count"
                      name="Transaction Count"
                      fill="#B91C1C"
                      radius={[4, 4, 0, 0]}
                      onClick={(barData) => {
                        if (barData?.category) {
                          handleOpenFailureCategory(barData.category);
                        }
                      }}
                      className="cursor-pointer"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <DataTable
            columns={getColumns()}
            data={rows}
            rowKey={(_, idx) => `${activeTab}-${idx}`}
            onRowClick={
              activeTab === 'failed-reasons'
                ? (r) => handleOpenFailureCategory(r.errorCategory)
                : undefined
            }
            emptyState={
              <EmptyState
                icon={BarChart3}
                title="No analytical rows returned"
                description="No PostgreSQL records matched this report query."
              />
            }
          />
        </>
      )}

      <Modal
        open={Boolean(selectedFailureCategory)}
        onClose={() => setSelectedFailureCategory(null)}
        title={`Failed Transactions: ${selectedFailureCategory || ''}`}
        subtitle={
          fromDate || toDate
            ? `Filtered date range: ${fromDate || 'Start'} to ${toDate || 'Today'}`
            : 'Individual PostgreSQL failure records matching this category'
        }
        maxWidth="max-w-3xl"
      >
        {drillLoading && <LoadingSkeleton variant="table" count={4} />}
        {!drillLoading && drillError && (
          <ErrorState
            title="Could not load category failed transactions"
            error={drillError}
            onRetry={() => loadCategoryFailures(selectedFailureCategory, drillPage)}
          />
        )}
        {!drillLoading && !drillError && drillData && (
          <div className="space-y-4">
            <DataTable
              compact
              rowKey="id"
              data={drillData.content || []}
              columns={[
                {
                  key: 'transactionId',
                  header: 'Transaction ID',
                  render: (r) => (
                    <span className="font-mono text-xs font-semibold text-[#0B1F3A]">
                      {r.transactionId}
                    </span>
                  ),
                },
                {
                  key: 'transactionType',
                  header: 'Type',
                  render: (r) => <StatusBadge status={r.transactionType} />,
                },
                {
                  key: 'failureReason',
                  header: 'Failure Reason',
                  render: (r) => (
                    <span className="block max-w-xs truncate text-xs text-slate-700" title={r.failureReason}>
                      {r.failureReason}
                    </span>
                  ),
                },
                {
                  key: 'amount',
                  header: 'Attempted',
                  align: 'right',
                  numeric: true,
                  render: (r) => formatINR(r.amount),
                },
                {
                  key: 'failedAt',
                  header: 'Failed At',
                  numeric: true,
                  render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.failedAt)}</span>,
                },
              ]}
              emptyState={
                <EmptyState
                  title="No matching failed transactions"
                  description="No individual failure rows matched this category."
                />
              }
            />
            {drillData.totalElements > 0 && (
              <Pagination
                page={drillData.page}
                totalPages={drillData.totalPages}
                totalElements={drillData.totalElements}
                size={drillData.size}
                onPageChange={handleDrillPageChange}
                showPageSize={false}
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
