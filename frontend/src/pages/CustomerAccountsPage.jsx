import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowRight, CheckCircle2, Clock, CreditCard, Eye, Plus, RefreshCw, Wallet } from 'lucide-react';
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
  const [accountRequests, setAccountRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [openModal, setOpenModal] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [submitConfirmation, setSubmitConfirmation] = useState(null);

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

  const loadAccountData = useCallback(async () => {
    const [acctList, reqList] = await Promise.all([
      customerPortalApi.getAccounts(),
      customerPortalApi.getAccountRequests ? customerPortalApi.getAccountRequests() : Promise.resolve([]),
    ]);
    return {
      accounts: Array.isArray(acctList) ? acctList : [],
      requests: Array.isArray(reqList) ? reqList : [],
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadAccountData()
      .then((res) => {
        if (!active) return;
        setAccounts(res.accounts);
        setAccountRequests(res.requests);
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
  }, [loadAccountData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await loadAccountData();
      setAccounts(res.accounts);
      setAccountRequests(res.requests);
    } catch (err) {
      setError(err);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const handleOpenAccountSubmit = async (values) => {
    setCreateError(null);
    setSubmitConfirmation(null);
    try {
      // Never pass customerId from client input; backend binds strictly to authenticated customer
      const submitted = await customerPortalApi.submitAccountRequest({
        accountType: values.accountType,
        initialBalance:
          values.initialBalance === '' || values.initialBalance === null
            ? 0
            : Number(values.initialBalance),
      });
      const confirmMsg =
        'Your bank account opening request has been submitted successfully. It is awaiting admin approval.';
      setSubmitConfirmation({
        requestId: submitted?.requestId,
        accountType: submitted?.accountType || values.accountType,
        message: confirmMsg,
      });
      addToast({
        type: 'success',
        title: 'Request Submitted',
        message: confirmMsg,
      });
      setOpenModal(false);
      reset({ accountType: 'SAVINGS', initialBalance: '0.00' });
      try {
        const res = await loadAccountData();
        setAccounts(res.accounts);
        setAccountRequests(res.requests);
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
        subtitle="Inspect active accounts and balances, or submit a Savings/Current account opening request for administrator approval."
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
              Request New Account
            </button>
          </div>
        }
      />

      {submitConfirmation && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <div>
            <p className="font-semibold">
              {submitConfirmation.message}
              {submitConfirmation.requestId ? ` (Request ID: ${submitConfirmation.requestId})` : ''}
            </p>
          </div>
        </div>
      )}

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
          title="No approved bank accounts yet"
          description="Submit an account opening request to begin banking with BankCore once an administrator approves it."
          action={
            <button
              type="button"
              onClick={() => setOpenModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132B4C]"
            >
              <Plus className="h-3.5 w-3.5 text-[#C59B27]" />
              Request New Account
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

      {/* Account Opening Requests Tracker */}
      {!loading && !error && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">My Account Opening Requests</h2>
            <p className="text-xs text-slate-500">
              Track your submitted requests awaiting administrator review or decision details
            </p>
          </div>

          {accountRequests.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No account opening requests submitted"
              description="Submit a Savings or Current account opening request to track its approval status here."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {accountRequests.map((req) => (
                <div
                  key={req.requestId || req.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-bold text-[#0B1F3A]">{req.requestId}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Submitted {formatDateTime(req.requestedAt)}
                      </p>
                    </div>
                    <StatusBadge status={req.status} showDot />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={req.accountType} />
                      <span className="font-semibold text-slate-800 tabular-nums">
                        Opening Deposit: {formatINR(req.initialBalance)}
                      </span>
                    </div>
                    {req.createdAccountNumber && (
                      <span className="font-mono text-xs font-semibold text-emerald-700">
                        Account: {req.createdAccountNumber}
                      </span>
                    )}
                  </div>

                  {req.status === 'PENDING' && (
                    <p className="mt-2.5 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
                      Awaiting administrator review before account activation.
                    </p>
                  )}

                  {req.status === 'REJECTED' && req.rejectionReason && (
                    <p className="mt-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-800">
                      <strong>Rejection Reason:</strong> {req.rejectionReason}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Submit Account Opening Request Modal */}
      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Submit Bank Account Opening Request"
        subtitle="Your request enters PENDING review and is activated once approved by an administrator."
      >
        {createError && (
          <div className="mb-4">
            <ErrorState title="Could not submit account opening request" error={createError} />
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
              {isSubmitting ? 'Submitting...' : 'Submit Account Request'}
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
