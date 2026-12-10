import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  ArrowUpRight,
  CreditCard,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { customerPortalApi } from '../api/customerPortalApi';
import { TransactionReceipt } from '../components/transactions/TransactionReceipt';
import { DataTable } from '../components/ui/DataTable';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCount, formatDateTime, formatINR } from '../utils/formatters';

export function CustomerDashboardPage() {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [profile, setProfile] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [accountRequests, setAccountRequests] = useState([]);
  const [recentTransactions, setRecentTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [selectedTx, setSelectedTx] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const fetchPortalOverview = useCallback(async () => {
    const [profileRes, accountsRes, requestsRes, txPage] = await Promise.all([
      customerPortalApi.getProfile(),
      customerPortalApi.getAccounts(),
      customerPortalApi.getAccountRequests ? customerPortalApi.getAccountRequests() : Promise.resolve([]),
      customerPortalApi.getTransactions({
        page: 0,
        size: 6,
        sortBy: 'createdAt',
        sortDir: 'desc',
      }),
    ]);
    return {
      profile: profileRes,
      accounts: Array.isArray(accountsRes) ? accountsRes : [],
      accountRequests: Array.isArray(requestsRes) ? requestsRes : [],
      transactions: txPage?.content || [],
      totalTransactions: txPage?.totalElements ?? 0,
    };
  }, []);

  const [totalTransactionCount, setTotalTransactionCount] = useState(0);

  useEffect(() => {
    let active = true;
    fetchPortalOverview()
      .then((res) => {
        if (!active) return;
        setProfile(res.profile);
        setAccounts(res.accounts);
        setAccountRequests(res.accountRequests);
        setRecentTransactions(res.transactions);
        setTotalTransactionCount(res.totalTransactions);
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
  }, [fetchPortalOverview]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetchPortalOverview();
      setProfile(res.profile);
      setAccounts(res.accounts);
      setAccountRequests(res.accountRequests);
      setRecentTransactions(res.transactions);
      setTotalTransactionCount(res.totalTransactions);
      addToast({
        type: 'success',
        title: 'Balances Synchronized',
        message: 'Customer accounts and ledger activity refreshed.',
        duration: 2500,
      });
    } catch (err) {
      setError(err);
      addToast({
        type: 'error',
        title: 'Refresh Failed',
        message: err.message,
      });
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const handleInspectTransaction = async (row) => {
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

  const totalBalance = accounts.reduce((acc, item) => acc + Number(item.balance || 0), 0);
  const activeAccountsCount = accounts.filter((a) => a.status === 'ACTIVE').length;

  const recentColumns = [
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
      header: 'Accounts',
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
        title={`Welcome, ${profile?.fullName || user?.fullName || user?.username || 'Customer'}`}
        subtitle="Your personal BankCore ledger overview — isolated strictly to your verified customer accounts."
        breadcrumbs={[
          { label: 'Customer Portal', to: '/customer/dashboard' },
          { label: 'Dashboard' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/customer/accounts"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5 text-[#A67F18]" />
              Request Account
            </Link>
            <Link
              to="/customer/payments"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-semibold text-white hover:bg-[#132B4C]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-[#C59B27]" />
              Move Funds
            </Link>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading || refreshing}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {loading && (
        <div className="space-y-6">
          <LoadingSkeleton variant="cards" count={4} />
          <LoadingSkeleton variant="table" count={5} />
        </div>
      )}

      {!loading && error && (
        <ErrorState
          title="Unable to load your BankCore overview"
          error={error}
          onRetry={handleRefresh}
        />
      )}

      {!loading && !error && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Balance"
              value={formatINR(totalBalance)}
              sublabel="Combined balance across your accounts"
              icon={Wallet}
              tone="navy"
            />
            <StatCard
              label="My Accounts"
              value={formatCount(accounts.length)}
              sublabel={`${activeAccountsCount} active banking account(s)`}
              icon={CreditCard}
              tone="emerald"
            />
            <StatCard
              label="Ledger Activity"
              value={formatCount(totalTransactionCount)}
              sublabel="Total recorded transactions"
              icon={ArrowLeftRight}
              tone="gold"
            />
            <StatCard
              label="Verified Profile"
              value={profile?.id ? `CUST-#${profile.id}` : 'ACTIVE'}
              sublabel={profile?.email || user?.email || 'Ownership isolated'}
              icon={ShieldCheck}
              tone="slate"
            />
          </div>

          {/* Quick Banking Actions */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">Quick Banking Actions</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Initiate real-time PostgreSQL ACID transactions on your accounts
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                to="/customer/payments?mode=DEPOSIT"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition-colors hover:border-[#0B1F3A] hover:bg-white"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <ArrowDownToLine className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">Deposit Funds</p>
                  <p className="text-[11px] text-slate-500">Credit an active own account</p>
                </div>
              </Link>

              <Link
                to="/customer/payments?mode=WITHDRAWAL"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition-colors hover:border-[#0B1F3A] hover:bg-white"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                  <ArrowUpFromLine className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">Withdraw Funds</p>
                  <p className="text-[11px] text-slate-500">Debit with balance check</p>
                </div>
              </Link>

              <Link
                to="/customer/payments?mode=TRANSFER"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition-colors hover:border-[#0B1F3A] hover:bg-white"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#C59B27]">
                  <ArrowLeftRight className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">Transfer Money</p>
                  <p className="text-[11px] text-slate-500">Atomic transfer from own account</p>
                </div>
              </Link>

              <Link
                to="/customer/profile"
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition-colors hover:border-[#0B1F3A] hover:bg-white"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-200/70 text-slate-700">
                  <UserCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">Manage Profile</p>
                  <p className="text-[11px] text-slate-500">View & update contact details</p>
                </div>
              </Link>
            </div>
          </section>

          {/* My Accounts Overview */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">My Bank Accounts</h2>
                <p className="text-xs text-slate-500">Live account balances and statuses</p>
              </div>
              <Link
                to="/customer/accounts"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
              >
                View All Accounts
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {accounts.length === 0 ? (
              <EmptyState
                icon={CreditCard}
                title="No bank accounts activated yet"
                description="Submit an account opening request and it will appear here once approved by an administrator."
                action={
                  <Link
                    to="/customer/accounts"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132B4C]"
                  >
                    Request Bank Account
                  </Link>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {accounts.map((acct) => (
                  <div
                    key={acct.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-sm font-bold text-[#0B1F3A]">
                          {acct.accountNumber}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">Account ID #{acct.id}</p>
                      </div>
                      <StatusBadge status={acct.status} showDot />
                    </div>
                    <p className="mt-4 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {formatINR(acct.balance)}
                    </p>
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                      <StatusBadge status={acct.accountType} />
                      <Link
                        to={`/customer/transactions?accountId=${acct.id}`}
                        className="font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
                      >
                        Statement →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Account Opening Request Statuses */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Account Opening Requests</h2>
                <p className="text-xs text-slate-500">
                  Real-time approval status (PENDING, APPROVED, or REJECTED) for your account requests
                </p>
              </div>
              <Link
                to="/customer/accounts"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
              >
                Request New Account
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {accountRequests.length === 0 ? (
              <EmptyState
                icon={CreditCard}
                title="No account opening requests yet"
                description="Need a new Savings or Current account? Submit an approval request from My Accounts."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {accountRequests.map((req) => (
                  <div
                    key={req.requestId || req.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#0B1F3A]">{req.requestId}</p>
                        <p className="text-[11px] text-slate-500">
                          {req.accountType} · Requested {formatDateTime(req.requestedAt)}
                        </p>
                      </div>
                      <StatusBadge status={req.status} showDot />
                    </div>
                    {req.createdAccountNumber && (
                      <p className="mt-2 font-mono text-xs font-semibold text-emerald-700">
                        Approved Account: {req.createdAccountNumber}
                      </p>
                    )}
                    {req.status === 'REJECTED' && req.rejectionReason && (
                      <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800">
                        <strong>Rejection Reason:</strong> {req.rejectionReason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Transactions */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Recent Transactions</h2>
                <p className="text-xs text-slate-500">Click any row to inspect the official receipt</p>
              </div>
              <Link
                to="/customer/transactions"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
              >
                Full Transaction History
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <DataTable
              compact
              columns={recentColumns}
              data={recentTransactions}
              rowKey="id"
              onRowClick={handleInspectTransaction}
              emptyState={
                <EmptyState
                  title="No transactions recorded yet"
                  description="Your deposits, withdrawals, and transfers will appear here."
                />
              }
            />
          </section>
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
