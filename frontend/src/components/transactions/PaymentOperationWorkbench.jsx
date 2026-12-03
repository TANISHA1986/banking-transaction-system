import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { CheckCircle2, RefreshCw, Sparkles } from 'lucide-react';
import { accountsApi } from '../../api/accountsApi';
import { transactionsApi } from '../../api/transactionsApi';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../ui/PageHeader';
import { ConfirmationDialog } from '../ui/ConfirmationDialog';
import { StatusBadge } from '../ui/StatusBadge';
import { ErrorState } from '../ui/ErrorState';
import { TransactionReceipt } from './TransactionReceipt';
import { formatINR } from '../../utils/formatters';

function generateTxId(prefix) {
  const short =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8).toUpperCase()
      : Math.random().toString(36).slice(2, 10).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${short}`;
}

const MODE_CONFIG = {
  DEPOSIT: {
    prefix: 'TXN-DEP',
    actionLabel: 'Execute Deposit',
    confirmTitle: 'Confirm Deposit Credit',
    accountLabel: 'Destination Account',
  },
  WITHDRAWAL: {
    prefix: 'TXN-WDR',
    actionLabel: 'Execute Withdrawal',
    confirmTitle: 'Confirm Withdrawal Debit',
    accountLabel: 'Source Account',
  },
  TRANSFER: {
    prefix: 'TXN-TRF',
    actionLabel: 'Execute Fund Transfer',
    confirmTitle: 'Confirm Atomic Fund Transfer',
  },
};

const defaultFetchAccounts = async () => {
  const page = await accountsApi.getAccounts({
    page: 0,
    size: 100,
    sortBy: 'id',
    sortDir: 'asc',
  });
  return page?.content || [];
};

export function PaymentOperationWorkbench({
  mode,
  title,
  subtitle,
  breadcrumbLabel,
  icon: Icon,
  embedded = false,
  homeBreadcrumb = { label: 'BankCore', to: '/admin' },
  fetchAccounts = defaultFetchAccounts,
  submitDeposit = transactionsApi.deposit,
  submitWithdraw = transactionsApi.withdraw,
  submitTransfer = transactionsApi.transfer,
  allowExternalTransferDestination = false,
}) {
  const cfg = MODE_CONFIG[mode];
  const { addToast } = useToast();

  const [accounts, setAccounts] = useState([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState(null);

  const [pendingPayload, setPendingPayload] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [receipt, setReceipt] = useState(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: {
      transactionId: generateTxId(cfg.prefix),
      accountId: '',
      sourceAccountId: '',
      destinationAccountId: '',
      amount: '',
      description: '',
    },
  });

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setAccountsError(null);
    try {
      const list = await fetchAccounts();
      setAccounts(Array.isArray(list) ? list : []);
    } catch (err) {
      setAccountsError(err);
    } finally {
      setLoadingAccounts(false);
    }
  }, [fetchAccounts]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const watchAccountId = watch('accountId');
  const watchSourceId = watch('sourceAccountId');
  const watchDestId = watch('destinationAccountId');
  const watchAmount = watch('amount');

  const accountById = useMemo(
    () => new Map(accounts.map((a) => [String(a.id), a])),
    [accounts]
  );

  const selectedSingle = accountById.get(String(watchAccountId));
  const selectedSource = accountById.get(String(watchSourceId));
  const selectedDest = accountById.get(String(watchDestId));

  const executeTransaction = async (formValues) => {
    setSubmitting(true);
    setSubmitError(null);

    try {
      let response;
      const normalizedTxId = formValues.transactionId?.trim() || undefined;
      const amountNum = Number(formValues.amount);
      const description = formValues.description?.trim() || undefined;

      if (mode === 'DEPOSIT') {
        response = await submitDeposit({
          transactionId: normalizedTxId,
          accountId: Number(formValues.accountId),
          amount: amountNum,
          description,
        });
      } else if (mode === 'WITHDRAWAL') {
        response = await submitWithdraw({
          transactionId: normalizedTxId,
          accountId: Number(formValues.accountId),
          amount: amountNum,
          description,
        });
      } else {
        response = await submitTransfer({
          transactionId: normalizedTxId,
          sourceAccountId: Number(formValues.sourceAccountId),
          destinationAccountId: Number(formValues.destinationAccountId),
          amount: amountNum,
          description,
        });
      }

      setReceipt(response);
      addToast({
        type: 'success',
        title: 'Transaction Committed',
        message: `${response.transactionId} completed (${formatINR(response.amount)}).`,
      });
      setValue('transactionId', generateTxId(cfg.prefix));
      setValue('amount', '');
      setValue('description', '');
      await loadAccounts();
    } catch (err) {
      setSubmitError(err);
      addToast({
        type: 'error',
        title: 'Transaction Rejected',
        message: err.message,
      });
    } finally {
      setSubmitting(false);
      setPendingPayload(null);
    }
  };

  const onValidatedSubmit = (values) => {
    setSubmitError(null);
    setPendingPayload(values);
  };

  const confirmSummaryMessage = () => {
    if (!pendingPayload) return '';
    const formattedAmt = formatINR(Number(pendingPayload.amount));
    if (mode === 'TRANSFER') {
      return `Transfer ${formattedAmt} atomically from ${
        selectedSource?.accountNumber || `#${pendingPayload.sourceAccountId}`
      } to ${
        selectedDest?.accountNumber || `#${pendingPayload.destinationAccountId}`
      }?`;
    }
    if (mode === 'DEPOSIT') {
      return `Credit ${formattedAmt} into account ${
        selectedSingle?.accountNumber || `#${pendingPayload.accountId}`
      }?`;
    }
    return `Debit ${formattedAmt} from account ${
      selectedSingle?.accountNumber || `#${pendingPayload.accountId}`
    }?`;
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <PageHeader
          title={title}
          subtitle={subtitle}
          breadcrumbs={[homeBreadcrumb, { label: breadcrumbLabel }]}
          actions={
            <button
              type="button"
              onClick={loadAccounts}
              disabled={loadingAccounts}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} />
              Sync Balances
            </button>
          }
        />
      )}

      {accountsError && (
        <ErrorState
          title="Unable to load accounts for payment desk"
          error={accountsError}
          onRetry={loadAccounts}
        />
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Form Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs xl:col-span-7">
          <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#C59B27]">
              {Icon && <Icon className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{title} Form</h2>
              <p className="text-xs text-slate-500">
                Pessimistic row locking & transactional audit logging enabled
              </p>
            </div>
          </div>

          {submitError && (
            <div className="mb-5">
              <ErrorState title="Backend rejected transaction" error={submitError} />
            </div>
          )}

          <form onSubmit={handleSubmit(onValidatedSubmit)} className="space-y-4" noValidate>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Idempotency Transaction ID
                </label>
                <button
                  type="button"
                  onClick={() => setValue('transactionId', generateTxId(cfg.prefix))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B1F3A] hover:text-[#A67F18]"
                >
                  <Sparkles className="h-3 w-3" />
                  Regenerate ID
                </button>
              </div>
              <input
                type="text"
                {...register('transactionId', {
                  maxLength: { value: 64, message: 'Transaction ID cannot exceed 64 characters' },
                })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
              />
              {errors.transactionId && (
                <p className="mt-1 text-xs text-red-600">{errors.transactionId.message}</p>
              )}
            </div>

            {mode !== 'TRANSFER' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {cfg.accountLabel} <span className="text-red-500">*</span>
                </label>
                <select
                  disabled={loadingAccounts}
                  {...register('accountId', { required: 'Please select an account' })}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                >
                  <option value="">
                    {loadingAccounts ? 'Loading accounts...' : 'Select account...'}
                  </option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      #{a.id} · {a.accountNumber} — {a.customerName} ({a.status} · {formatINR(a.balance)})
                    </option>
                  ))}
                </select>
                {errors.accountId && (
                  <p className="mt-1 text-xs text-red-600">{errors.accountId.message}</p>
                )}
                {selectedSingle && (
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <span className="text-slate-600">
                      Current Balance:{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {formatINR(selectedSingle.balance)}
                      </strong>
                    </span>
                    <StatusBadge status={selectedSingle.status} showDot />
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Source Account <span className="text-red-500">*</span>
                  </label>
                  <select
                    disabled={loadingAccounts}
                    {...register('sourceAccountId', {
                      required: 'Source account is required',
                    })}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  >
                    <option value="">Select source...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.accountNumber} — {a.customerName} ({formatINR(a.balance)})
                      </option>
                    ))}
                  </select>
                  {errors.sourceAccountId && (
                    <p className="mt-1 text-xs text-red-600">{errors.sourceAccountId.message}</p>
                  )}
                  {selectedSource && (
                    <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                      Balance: {formatINR(selectedSource.balance)} · {selectedSource.status}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="workbench-dest-account"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Destination Account {allowExternalTransferDestination ? 'ID' : ''}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  {allowExternalTransferDestination ? (
                    <>
                      <input
                        id="workbench-dest-account"
                        type="number"
                        min="1"
                        step="1"
                        placeholder="Enter destination Account ID"
                        {...register('destinationAccountId', {
                          required: 'Destination account ID is required',
                          validate: (val) => {
                            const num = Number(val);
                            if (!Number.isInteger(num) || num <= 0) {
                              return 'Destination account ID must be a positive integer';
                            }
                            if (String(num) === String(watchSourceId)) {
                              return 'Source and destination accounts must differ';
                            }
                            return true;
                          },
                        })}
                        className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                      />
                      {accounts.filter((a) => String(a.id) !== String(watchSourceId)).length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500">Own accounts:</span>
                          {accounts
                            .filter((a) => String(a.id) !== String(watchSourceId))
                            .map((a) => (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => setValue('destinationAccountId', String(a.id), { shouldValidate: true })}
                                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:border-[#0B1F3A] hover:bg-white"
                              >
                                #{a.id} · {a.accountNumber}
                              </button>
                            ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <select
                      id="workbench-dest-account"
                      disabled={loadingAccounts}
                      {...register('destinationAccountId', {
                        required: 'Destination account is required',
                        validate: (val) =>
                          val !== watchSourceId || 'Source and destination accounts must differ',
                      })}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                    >
                      <option value="">Select destination...</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.accountNumber} — {a.customerName} ({formatINR(a.balance)})
                        </option>
                      ))}
                    </select>
                  )}
                  {errors.destinationAccountId && (
                    <p className="mt-1 text-xs text-red-600">
                      {errors.destinationAccountId.message}
                    </p>
                  )}
                  {selectedDest && (
                    <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                      Balance: {formatINR(selectedDest.balance)} · {selectedDest.status}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Amount (INR) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                {...register('amount', {
                  required: 'Amount is required',
                  validate: (val) => {
                    const num = Number(val);
                    if (Number.isNaN(num) || num < 0.01) {
                      return 'Amount must be at least ₹0.01';
                    }
                    return true;
                  },
                })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-base font-semibold text-slate-900 tabular-nums focus:border-[#0B1F3A] focus:outline-none"
              />
              {errors.amount && (
                <p className="mt-1 text-xs text-red-600">{errors.amount.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Ledger Narrative / Description
              </label>
              <input
                type="text"
                {...register('description', {
                  maxLength: { value: 255, message: 'Description cannot exceed 255 characters' },
                })}
                placeholder="e.g. RTGS settlement / branch cash deposit"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
              />
              {errors.description && (
                <p className="mt-1 text-xs text-red-600">{errors.description.message}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() =>
                  reset({
                    transactionId: generateTxId(cfg.prefix),
                    accountId: '',
                    sourceAccountId: '',
                    destinationAccountId: '',
                    amount: '',
                    description: '',
                  })
                }
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset Form
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#132B4C] disabled:opacity-60"
              >
                {cfg.actionLabel}
                {watchAmount && Number(watchAmount) > 0 && (
                  <span className="text-[#C59B27] tabular-nums">
                    ({formatINR(Number(watchAmount))})
                  </span>
                )}
              </button>
            </div>
          </form>
        </section>

        {/* Live Receipt / Result Panel */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs xl:col-span-5">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Transaction Receipt</h2>
              <p className="text-xs text-slate-500">Live commitment returned by PostgreSQL</p>
            </div>
            {receipt && <CheckCircle2 className="h-5 w-5 text-emerald-600" />}
          </div>

          {receipt ? (
            <TransactionReceipt transaction={receipt} />
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-700">Awaiting submission</p>
              <p className="mt-1 text-xs text-slate-500">
                Submit a validated transaction to view the official ledger receipt and status.
              </p>
            </div>
          )}
        </section>
      </div>

      <ConfirmationDialog
        open={Boolean(pendingPayload)}
        onClose={() => setPendingPayload(null)}
        onConfirm={() => executeTransaction(pendingPayload)}
        loading={submitting}
        title={cfg.confirmTitle}
        message={confirmSummaryMessage()}
        confirmLabel={cfg.actionLabel}
      />
    </div>
  );
}
