import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowRight, CreditCard, Eye, Plus, RefreshCw, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { customerPortalApi } from '../api/customerPortalApi';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../context/ToastContext';
import { formatCount, formatDateTime, formatINR } from '../utils/formatters';

export function CustomerAccountsPage() {
  const { addToast } = useToast();

  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [openModal, setOpenModal] = useState(false);
  const [createError, setCreateError] = useState(null);

  const [inspectedAccount, setInspectedAccount] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      accountType: 'SAVINGS',
      initialBalance: '0.00',
    },
  });

  const loadAccounts = useCallback(async () => {
    const list = await customerPortalApi.getAccounts();
    return Array.isArray(list) ? list : [];
  }, []);

  useEffect(() => {
    let active = true;
    loadAccounts()
      .then((list) => {
        if (!active) return;
        setAccounts(list);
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
  }, [loadAccounts]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const list = await loadAccounts();
      setAccounts(list);
    } catch (err) {
      setError(err);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const handleOpenAccountSubmit = async (values) => {
    setCreateError(null);
    try {
      // Never pass customerId from client input; backend binds strictly to authenticated customer
      const created = await customerPortalApi.openAccount({
        accountType: values.accountType,
        initialBalance:
          values.initialBalance === '' || values.initialBalance === null
            ? 0
            : Number(values.initialBalance),
      });
      addToast({
        type: 'success',
        title: 'Account Opened',
        message: `${created.accountNumber} (${created.accountType}) created with ${formatINR(created.balance)}.`,
      });
      setOpenModal(false);
      reset({ accountType: 'SAVINGS', initialBalance: '0.00' });
      try {
        const list = await loadAccounts();
        setAccounts(list);
      } catch (reloadErr) {
        setError(reloadErr);
      }
    } catch (err) {
      setCreateError(err);
    }
  };

  const handleInspectAccount = async (acct) => {
    setInspectedAccount(acct);
    setInspectError(null);
    setInspectLoading(true);
    try {
      const fresh = await customerPortalApi.getAccountById(acct.id);
      setInspectedAccount(fresh);
    } catch (err) {
      setInspectError(err);
    } finally {
      setInspectLoading(false);
    }
  };

  const totalBalance = accounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);
  const activeCount = accounts.filter((a) => a.status === 'ACTIVE').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Bank Accounts"
        subtitle="Inspect live balances and statuses, or open a new Savings or Current account under your profile."
        breadcrumbs={[
          { label: 'Customer Portal', to: '/customer/dashboard' },
          { label: 'My Accounts' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading || refreshing}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setOpenModal(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-semibold text-white hover:bg-[#132B4C]"
            >
              <Plus className="h-3.5 w-3.5 text-[#C59B27]" />
              Open New Account
            </button>
          </div>
        }
      />

      {!loading && !error && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label="Total Portfolio Balance"
            value={formatINR(totalBalance)}
            sublabel="Across all your accounts"
            icon={Wallet}
            tone="navy"
          />
          <StatCard
            label="Total Accounts"
            value={formatCount(accounts.length)}
            sublabel="Owned by your profile"
            icon={CreditCard}
            tone="slate"
          />
          <StatCard
            label="Active Accounts"
            value={formatCount(activeCount)}
            sublabel="Eligible for instant payments"
            icon={CreditCard}
            tone="emerald"
          />
        </div>
      )}

      {loading && <LoadingSkeleton variant="cards" count={3} />}

      {!loading && error && (
        <ErrorState title="Unable to load your accounts" error={error} onRetry={handleRefresh} />
      )}

      {!loading && !error && accounts.length === 0 && (
        <EmptyState
          icon={CreditCard}
          title="No accounts found"
          description="Open a new SAVINGS or CURRENT account to begin banking with BankCore."
          action={
            <button
              type="button"
              onClick={() => setOpenModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132B4C]"
            >
              <Plus className="h-3.5 w-3.5 text-[#C59B27]" />
              Open New Account
            </button>
          }
        />
      )}

      {!loading && !error && accounts.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((acct) => (
            <article
              key={acct.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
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

                <div className="mt-3 flex items-center gap-2">
                  <StatusBadge status={acct.accountType} />
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Updated {formatDateTime(acct.updatedAt)}
                  </span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => handleInspectAccount(acct)}
                  className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-[#0B1F3A]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Details
                </button>
                <Link
                  to={`/customer/transactions?accountId=${acct.id}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
                >
                  Transactions
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Open Account Modal */}
      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Open New Bank Account"
        subtitle="Creates an account directly under your verified customer profile."
      >
        {createError && (
          <div className="mb-4">
            <ErrorState title="Could not open account" error={createError} />
          </div>
        )}

        <form onSubmit={handleSubmit(handleOpenAccountSubmit)} className="space-y-4" noValidate>
          <div>
            <label htmlFor="cust-acct-type" className="block text-xs font-semibold text-slate-700">
              Account Type <span className="text-red-500">*</span>
            </label>
            <select
              id="cust-acct-type"
              {...register('accountType', { required: 'Account type is required' })}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            >
              <option value="SAVINGS">SAVINGS</option>
              <option value="CURRENT">CURRENT</option>
            </select>
            {errors.accountType && (
              <p className="mt-1 text-xs text-red-600">{errors.accountType.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="cust-acct-balance" className="block text-xs font-semibold text-slate-700">
              Initial Opening Deposit (INR)
            </label>
            <input
              id="cust-acct-balance"
              type="number"
              step="0.01"
              min="0"
              {...register('initialBalance', {
                validate: (val) => {
                  if (val === '' || val === null || val === undefined) return true;
                  const num = Number(val);
                  if (Number.isNaN(num) || num < 0) {
                    return 'Initial balance cannot be negative';
                  }
                  return true;
                },
              })}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-900 tabular-nums focus:border-[#0B1F3A] focus:outline-none"
            />
            {errors.initialBalance && (
              <p className="mt-1 text-xs text-red-600">{errors.initialBalance.message}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setOpenModal(false)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132B4C] disabled:opacity-60"
            >
              {isSubmitting ? 'Opening...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Account Detail Modal */}
      <Modal
        open={Boolean(inspectedAccount)}
        onClose={() => setInspectedAccount(null)}
        title="Account Snapshot"
        subtitle={inspectedAccount?.accountNumber}
      >
        {inspectLoading && <LoadingSkeleton variant="table" count={3} />}
        {!inspectLoading && inspectError && (
          <ErrorState title="Could not inspect account" error={inspectError} />
        )}
        {!inspectLoading && !inspectError && inspectedAccount && (
          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
            <div className="flex justify-between px-4 py-2.5">
              <dt className="text-slate-500">Account Number</dt>
              <dd className="font-mono font-semibold text-slate-900">
                {inspectedAccount.accountNumber}
              </dd>
            </div>
            <div className="flex justify-between px-4 py-2.5">
              <dt className="text-slate-500">Account Type</dt>
              <dd><StatusBadge status={inspectedAccount.accountType} /></dd>
            </div>
            <div className="flex justify-between px-4 py-2.5">
              <dt className="text-slate-500">Status</dt>
              <dd><StatusBadge status={inspectedAccount.status} showDot /></dd>
            </div>
            <div className="flex justify-between px-4 py-2.5">
              <dt className="text-slate-500">Available Balance</dt>
              <dd className="font-bold text-slate-900 tabular-nums">
                {formatINR(inspectedAccount.balance)}
              </dd>
            </div>
            <div className="flex justify-between px-4 py-2.5">
              <dt className="text-slate-500">Opened On</dt>
              <dd className="text-xs text-slate-700 tabular-nums">
                {formatDateTime(inspectedAccount.createdAt)}
              </dd>
            </div>
          </dl>
        )}
      </Modal>
    </div>
  );
}
