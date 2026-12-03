import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpRight,
  ArrowUpFromLine,
  Ban,
  CheckCircle2,
  CreditCard,
  Database,
  Layers,
  RefreshCw,
  Users,
} from 'lucide-react';
import { dashboardApi } from '../api/dashboardApi';
import { transactionsApi } from '../api/transactionsApi';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { DateRangeFilter } from '../components/ui/DateRangeFilter';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Drawer } from '../components/ui/Drawer';
import { TransactionReceipt } from '../components/transactions/TransactionReceipt';
import { DailyTrendsChart } from '../components/dashboard/DailyTrendsChart';
import { TypeDistributionChart } from '../components/dashboard/TypeDistributionChart';
import { StatusBreakdownCard } from '../components/dashboard/StatusBreakdownCard';
import {
  formatCount,
  formatDateTime,
  formatDurationMs,
  formatINR,
} from '../utils/formatters';

export function DashboardPage() {
  const outletContext = useOutletContext() || {};
  const { setAlertCount } = outletContext;
  const { addToast } = useToast();

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [selectedTx, setSelectedTx] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const loadSummary = useCallback(
    async ({ silent = false, showToastOnRefresh = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const data = await dashboardApi.getSummary({ fromDate, toDate });
        setSummary(data);
        setLastUpdated(new Date());
        if (setAlertCount) {
          setAlertCount((data.failedTransactions || 0) + (data.rejectedTransactions || 0));
        }
        if (showToastOnRefresh) {
          addToast({
            type: 'success',
            title: 'Dashboard Refreshed',
            message: 'Metrics synchronized with live PostgreSQL state.',
            duration: 2800,
          });
        }
      } catch (err) {
        setError(err);
        if (showToastOnRefresh) {
          addToast({
            type: 'error',
            title: 'Refresh Failed',
            message: err.message,
          });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fromDate, toDate, setAlertCount, addToast]
  );

  useEffect(() => {
    loadSummary({ silent: false });
  }, [loadSummary]);

  const handleOpenTransactionDetail = async (row) => {
    setSelectedTx(row);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const fullDetails = await transactionsApi.getTransactionDetails(row.transactionId);
      setSelectedTx(fullDetails);
    } catch (err) {
      setDetailError(err);
    } finally {
      setDetailLoading(false);
    }
  };

  const recentTxColumns = [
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
      key: 'execution',
      header: 'Worker / Time',
      render: (row) => (
        <div className="text-xs text-slate-500 tabular-nums">
          <p className="font-mono text-[11px] text-slate-700">
            {row.threadName || '—'} · {formatDurationMs(row.durationMs)}
          </p>
          <p>{formatDateTime(row.createdAt)}</p>
        </div>
      ),
    },
  ];

  const topAccountColumns = [
    {
      key: 'accountNumber',
      header: 'Account',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{row.accountNumber}</p>
          <p className="text-xs text-slate-500">{row.customerName}</p>
        </div>
      ),
    },
    {
      key: 'accountType',
      header: 'Type',
      render: (row) => <StatusBadge status={row.accountType} />,
    },
    {
      key: 'currentBalance',
      header: 'Balance',
      align: 'right',
      numeric: true,
      render: (row) => (
        <span className="font-medium text-slate-800">{formatINR(row.currentBalance)}</span>
      ),
    },
    {
      key: 'totalTransactions',
      header: 'Txns',
      align: 'right',
      numeric: true,
      render: (row) => (
        <span className="font-semibold text-slate-900">{formatCount(row.totalTransactions)}</span>
      ),
    },
    {
      key: 'totalMonetaryVolume',
      header: 'Total Volume',
      align: 'right',
      numeric: true,
      render: (row) => (
        <span className="font-semibold text-[#0B1F3A]">{formatINR(row.totalMonetaryVolume)}</span>
      ),
    },
  ];

  const isEmptyDatabase =
    summary &&
    summary.totalCustomers === 0 &&
    summary.totalAccounts === 0 &&
    summary.totalTransactions === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="BankCore Executive Overview"
        subtitle="Enterprise Banking & Transaction Management System — real-time ledger throughput and PostgreSQL integrity."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Dashboard' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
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
            <button
              type="button"
              disabled={loading || refreshing}
              onClick={() => loadSummary({ silent: Boolean(summary), showToastOnRefresh: true })}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#132B4C] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {lastUpdated && !error && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {fromDate || toDate
              ? `Filtered transaction window: ${fromDate || 'Beginning'} to ${toDate || 'Present'}`
              : 'Showing full ledger dataset'}
          </span>
          <span className="tabular-nums">
            Last synced: {formatDateTime(lastUpdated.toISOString())}
          </span>
        </div>
      )}

      {loading && (
        <div className="space-y-6">
          <LoadingSkeleton variant="cards" count={4} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <LoadingSkeleton variant="chart" />
            </div>
            <LoadingSkeleton variant="chart" />
          </div>
          <LoadingSkeleton variant="table" count={5} />
        </div>
      )}

      {!loading && error && (
        <ErrorState
          title="Unable to fetch dashboard summary"
          error={error}
          onRetry={() => loadSummary({ silent: false })}
        />
      )}

      {!loading && !error && summary && (
        <>
          {isEmptyDatabase && (
            <EmptyState
              icon={Database}
              title="No banking records in database yet"
              description="The connected PostgreSQL database currently contains zero customers, accounts, and transactions. Create customers or load seed data to inspect analytics."
              action={
                <Link
                  to="/customers"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#132B4C]"
                >
                  Go to Customers
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
          )}

          {/* Primary KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Customers"
              value={formatCount(summary.totalCustomers)}
              sublabel="Registered banking profiles"
              icon={Users}
              tone="navy"
            />
            <StatCard
              label="Total Accounts"
              value={formatCount(summary.totalAccounts)}
              sublabel={`${formatCount(summary.activeAccounts)} active · ${formatCount(
                summary.frozenAccounts
              )} frozen · ${formatCount(summary.inactiveAccounts)} inactive`}
              icon={CreditCard}
              tone="gold"
              emphasis
            />
            <StatCard
              label="Total Transactions"
              value={formatCount(summary.totalTransactions)}
              sublabel="All recorded ledger attempts"
              icon={Layers}
              tone="slate"
            />
            <StatCard
              label="Successful Transactions"
              value={formatCount(summary.successfulTransactions)}
              sublabel={
                summary.totalTransactions > 0
                  ? `${((summary.successfulTransactions / summary.totalTransactions) * 100).toFixed(
                      1
                    )}% completion rate`
                  : '0.0% completion rate'
              }
              icon={CheckCircle2}
              tone="emerald"
            />
          </div>

          {/* Transaction Outcomes & INR Volume Overview */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              label="Failed Transactions"
              value={formatCount(summary.failedTransactions)}
              sublabel="Business rule or balance failures"
              icon={AlertTriangle}
              tone="crimson"
            />
            <StatCard
              label="Rejected Transactions"
              value={formatCount(summary.rejectedTransactions)}
              sublabel="Duplicates & pool rejections"
              icon={Ban}
              tone="amber"
            />
            <StatCard
              label="Total Deposits"
              value={formatINR(summary.totalDepositAmount)}
              sublabel="Settled credit volume"
              icon={ArrowDownToLine}
              tone="emerald"
            />
            <StatCard
              label="Total Withdrawals"
              value={formatINR(summary.totalWithdrawalAmount)}
              sublabel="Settled debit volume"
              icon={ArrowUpFromLine}
              tone="slate"
            />
            <StatCard
              label="Total Transfers"
              value={formatINR(summary.totalTransferAmount)}
              sublabel="Atomic account-to-account volume"
              icon={ArrowLeftRight}
              tone="gold"
            />
          </div>

          {/* Analytics Charts Row */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <DailyTrendsChart data={summary.dailyTrends || []} />
            </div>
            <TypeDistributionChart data={summary.typeDistribution || []} />
          </div>

          {/* Status Breakdown + Recent Failed Transactions */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <StatusBreakdownCard
              totalTransactions={summary.totalTransactions}
              successfulTransactions={summary.successfulTransactions}
              failedTransactions={summary.failedTransactions}
              rejectedTransactions={summary.rejectedTransactions}
              activeAccounts={summary.activeAccounts}
              frozenAccounts={summary.frozenAccounts}
              inactiveAccounts={summary.inactiveAccounts}
            />

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-2">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Recent Failed & Rejected Transactions
                  </h2>
                  <p className="text-xs text-slate-500">
                    Durable failure log captured outside rolled-back ledger transactions
                  </p>
                </div>
                <Link
                  to="/failed-transactions"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] transition-colors hover:text-[#A67F18]"
                >
                  View all
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {!summary.recentFailures || summary.recentFailures.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="Zero recent failures"
                  description="No failed or rejected transactions were recorded in this window."
                />
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {summary.recentFailures.map((fail) => (
                    <div
                      key={fail.id}
                      className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {fail.transactionId}
                          </span>
                          <StatusBadge status={fail.status} />
                          <span className="rounded bg-red-50 px-2 py-0.5 font-mono text-[11px] font-medium text-red-700">
                            {fail.errorCategory}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs text-slate-600">{fail.failureReason}</p>
                      </div>
                      <div className="shrink-0 text-left sm:text-right tabular-nums">
                        <p className="text-sm font-semibold text-slate-900">
                          {formatINR(fail.amount)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateTime(fail.failedAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Recent Transactions + Top Active Accounts */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <section className="space-y-3 xl:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Recent Transactions</h2>
                  <p className="text-xs text-slate-500">
                    Click any transaction row to inspect full receipt & audit trail
                  </p>
                </div>
                <Link
                  to="/transactions"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] transition-colors hover:text-[#A67F18]"
                >
                  Open Ledger
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <DataTable
                compact
                columns={recentTxColumns}
                data={summary.recentTransactions || []}
                rowKey="id"
                onRowClick={handleOpenTransactionDetail}
                emptyState={
                  <EmptyState
                    title="No recent transactions"
                    description="Submit a deposit, withdrawal, transfer, or batch to see live ledger entries."
                  />
                }
              />
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Top Active Accounts</h2>
                  <p className="text-xs text-slate-500">
                    Ranked by settled transaction count & volume
                  </p>
                </div>
                <Link
                  to="/reports"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] transition-colors hover:text-[#A67F18]"
                >
                  SQL Reports
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <DataTable
                compact
                columns={topAccountColumns}
                data={summary.topActiveAccounts || []}
                rowKey="accountId"
                emptyState={
                  <EmptyState
                    title="No active account volume"
                    description="Accounts with settled SUCCESS transactions appear here."
                  />
                }
              />
            </section>
          </div>
        </>
      )}

      <Drawer
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title="Transaction Receipt & Audit Detail"
        subtitle={selectedTx?.transactionId}
      >
        {detailLoading && (
          <div className="space-y-3">
            <LoadingSkeleton variant="table" count={4} />
          </div>
        )}
        {!detailLoading && detailError && (
          <div className="mb-4">
            <ErrorState
              title="Could not load full audit events"
              error={detailError}
            />
          </div>
        )}
        {!detailLoading && selectedTx && <TransactionReceipt transaction={selectedTx} />}
      </Drawer>
    </div>
  );
}
