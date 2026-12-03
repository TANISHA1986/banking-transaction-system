import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  ArrowUpRight,
  Ban,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Info,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { dashboardApi } from '../api/dashboardApi';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { DateRangeFilter } from '../components/ui/DateRangeFilter';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { DailyTrendsChart } from '../components/dashboard/DailyTrendsChart';
import { TypeDistributionChart } from '../components/dashboard/TypeDistributionChart';
import { StatusBreakdownCard } from '../components/dashboard/StatusBreakdownCard';
import { AdminCustomersSection } from '../components/admin/AdminCustomersSection';
import { AdminAccountsSection } from '../components/admin/AdminAccountsSection';
import { AdminTransactionsSection } from '../components/admin/AdminTransactionsSection';
import { AdminTelemetryPanel } from '../components/admin/AdminTelemetryPanel';
import { ReportsAnalyticsPage } from './ReportsAnalyticsPage';
import { CustomerFormModal } from '../components/customers/CustomerFormModal';
import { OpenAccountModal } from '../components/accounts/OpenAccountModal';
import { formatCount, formatDateTime, formatINR } from '../utils/formatters';

const ADMIN_TABS = [
  { id: 'overview', label: 'Analytics & Overview', icon: BarChart3 },
  { id: 'customers', label: 'Customer Administration', icon: Users },
  { id: 'accounts', label: 'Account Administration', icon: CreditCard },
  { id: 'transactions', label: 'Transaction Monitoring', icon: Layers },
  { id: 'reports', label: '5 SQL Reports', icon: BarChart3 },
  { id: 'telemetry', label: 'System Monitoring', icon: Activity },
];

export function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const loadSummary = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const data = await dashboardApi.getSummary({ fromDate, toDate });
        setSummary(data);
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fromDate, toDate]
  );

  useEffect(() => {
    loadSummary({ silent: false });
  }, [loadSummary]);

  const topAccountCols = [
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
    {
      key: 'currentBalance',
      header: 'Balance',
      align: 'right',
      numeric: true,
      render: (r) => formatINR(r.currentBalance),
    },
    {
      key: 'totalTransactions',
      header: 'Txns',
      align: 'right',
      numeric: true,
      render: (r) => formatCount(r.totalTransactions),
    },
    {
      key: 'totalMonetaryVolume',
      header: 'Volume',
      align: 'right',
      numeric: true,
      render: (r) => <span className="font-semibold text-[#0B1F3A]">{formatINR(r.totalMonetaryVolume)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="BankCore Admin Dashboard"
        subtitle="Enterprise Banking & Transaction Management System — centralized administration, auditing, and telemetry."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Admin Dashboard' }]}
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
              onClick={() => loadSummary({ silent: Boolean(summary) })}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white hover:bg-[#132B4C] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Console
            </button>
          </div>
        }
      />

      {/* Visually Distinct Admin Command Banner */}
      <section className="overflow-hidden rounded-2xl border border-[#1E3A5F] bg-[#0B1F3A] text-white shadow-sm">
        <div className="border-b border-[#1E3A5F] px-6 py-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C59B27]/40 bg-[#132B4C]">
                <ShieldCheck className="h-5 w-5 text-[#C59B27]" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-white">
                    BankCore Operations &amp; Administration Console
                  </h2>
                  <span className="rounded-full border border-[#C59B27]/40 bg-[#C59B27]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#E9C968]">
                    Operations Mode
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  Manage customers, open accounts, monitor concurrent transactions, audit failures, and inspect PostgreSQL telemetry from one unified control plane.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCustomerModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#132B4C] px-3.5 text-xs font-medium text-white transition-colors hover:border-[#C59B27]/50"
              >
                <UserPlus className="h-3.5 w-3.5 text-[#C59B27]" />
                Add Customer
              </button>
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#C59B27] px-3.5 text-xs font-semibold text-[#0B1F3A] transition-colors hover:bg-[#D6B24A]"
              >
                <Plus className="h-3.5 w-3.5" />
                Open Account
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 bg-[#071529]/70 px-6 py-2.5 text-[11px] text-slate-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 shrink-0 text-[#C59B27]" />
            <span>
              <strong>Access Control Status:</strong> Backend Spring Security, JWT authentication, and server-side RBAC (`ADMIN`, `OPERATOR`, `CUSTOMER`) are active; frontend login and role-portal integration will be completed in Phase 2.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 font-medium text-slate-200">
            <Link to="/failed-transactions" className="hover:text-[#C59B27]">
              Failed Log →
            </Link>
            <Link to="/reports" className="hover:text-[#C59B27]">
              SQL Reports →
            </Link>
          </div>
        </div>
      </section>

      {/* Section A — Executive Overview KPIs */}
      {loading && <LoadingSkeleton variant="cards" count={4} />}
      {!loading && error && (
        <ErrorState title="Unable to load Admin Overview metrics" error={error} onRetry={() => loadSummary({ silent: false })} />
      )}
      {!loading && !error && summary && (
        <div className="space-y-4">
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
              sublabel="All recorded ledger operations"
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
                    )}% success rate`
                  : '0.0% success rate'
              }
              icon={CheckCircle2}
              tone="emerald"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              label="Failed Transactions"
              value={formatCount(summary.failedTransactions)}
              sublabel="Balance or rule violations"
              icon={AlertTriangle}
              tone="crimson"
            />
            <StatCard
              label="Rejected Transactions"
              value={formatCount(summary.rejectedTransactions)}
              sublabel="Duplicates & saturation"
              icon={Ban}
              tone="amber"
            />
            <StatCard
              label="Total Deposits"
              value={formatINR(summary.totalDepositAmount)}
              sublabel="Settled credit inflow"
              icon={ArrowDownToLine}
              tone="emerald"
            />
            <StatCard
              label="Total Withdrawals"
              value={formatINR(summary.totalWithdrawalAmount)}
              sublabel="Settled debit outflow"
              icon={ArrowUpFromLine}
              tone="slate"
            />
            <StatCard
              label="Total Transfers"
              value={formatINR(summary.totalTransferAmount)}
              sublabel="Atomic internal movement"
              icon={ArrowLeftRight}
              tone="gold"
            />
          </div>
        </div>
      )}

      {/* Admin Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Admin Dashboard Sections"
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
      >
        {ADMIN_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#C59B27]' : 'text-slate-400'}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <DailyTrendsChart data={summary.dailyTrends || []} />
            </div>
            <TypeDistributionChart data={summary.typeDistribution || []} />
          </div>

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

            <section className="space-y-3 xl:col-span-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Top Active Accounts</h3>
                <Link
                  to="/accounts"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
                >
                  Manage Accounts
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <DataTable
                compact
                columns={topAccountCols}
                data={summary.topActiveAccounts || []}
                rowKey="accountId"
                emptyState={<EmptyState title="No settled account volume" description="Top active accounts appear here once transactions settle." />}
              />

              <div className="pt-2">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Recent Failed &amp; Rejected Events
                  </h3>
                  <Link
                    to="/failed-transactions"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
                  >
                    Investigate Failures
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                {!summary.recentFailures || summary.recentFailures.length === 0 ? (
                  <EmptyState icon={CheckCircle2} title="Zero recent failures" description="No recent failure entries found." />
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                    {summary.recentFailures.slice(0, 4).map((f) => (
                      <div key={f.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">{f.transactionId}</span>
                            <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-red-700">
                              {f.errorCategory}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-slate-500">{f.failureReason}</p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="font-semibold text-slate-900">{formatINR(f.amount)}</p>
                          <p className="text-[11px] text-slate-400">{formatDateTime(f.failedAt)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {activeTab === 'customers' && (
        <AdminCustomersSection onDataChanged={() => loadSummary({ silent: true })} />
      )}

      {activeTab === 'accounts' && (
        <AdminAccountsSection onDataChanged={() => loadSummary({ silent: true })} />
      )}

      {activeTab === 'transactions' && <AdminTransactionsSection />}

      {activeTab === 'reports' && <ReportsAnalyticsPage embedded />}

      {activeTab === 'telemetry' && <AdminTelemetryPanel />}

      <CustomerFormModal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        onSaved={() => loadSummary({ silent: true })}
      />

      <OpenAccountModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        onCreated={() => loadSummary({ silent: true })}
      />
    </div>
  );
}
