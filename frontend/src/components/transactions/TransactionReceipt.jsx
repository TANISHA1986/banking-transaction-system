import { Printer } from 'lucide-react';
import { StatusBadge } from '../ui/StatusBadge';
import { formatDateTime, formatDurationMs, formatINR } from '../../utils/formatters';

export function TransactionReceipt({ transaction, onPrint }) {
  if (!transaction) return null;

  const rows = [
    ['Transaction ID', transaction.transactionId],
    ['Operation Type', transaction.transactionType],
    ['Status', <StatusBadge key="status" status={transaction.status} showDot />],
    ['Amount', <span key="amt" className="text-base font-semibold text-slate-900 tabular-nums">{formatINR(transaction.amount)}</span>],
    [
      'Source Account',
      transaction.sourceAccountNumber
        ? `${transaction.sourceAccountNumber} (ID #${transaction.sourceAccountId})`
        : '—',
    ],
    [
      'Destination Account',
      transaction.destinationAccountNumber
        ? `${transaction.destinationAccountNumber} (ID #${transaction.destinationAccountId})`
        : '—',
    ],
    ['Description', transaction.description || '—'],
    ['Worker Thread', transaction.threadName || '—'],
    ['Processing Latency', formatDurationMs(transaction.durationMs)],
    ['Timestamp', formatDateTime(transaction.createdAt)],
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              BankCore Official Ledger Record
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
              {transaction.transactionId}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={transaction.status} showDot />
            <button
              type="button"
              onClick={onPrint || (() => window.print())}
              className="no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>

      {transaction.failureReason && (
        <div className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs text-red-800">
          <p className="font-semibold">
            Failure Details{transaction.errorCategory ? ` (${transaction.errorCategory})` : ''}
          </p>
          <p className="mt-1">{transaction.failureReason}</p>
        </div>
      )}

      <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {rows.map(([label, val]) => (
          <div key={label} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
            <dt className="shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 text-right font-medium text-slate-800 break-words">{val}</dd>
          </div>
        ))}
      </dl>

      {Array.isArray(transaction.audits) && transaction.audits.length > 0 && (
        <div>
          <h4 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Execution Audit Trail ({transaction.audits.length})
          </h4>
          <div className="space-y-2">
            {transaction.audits.map((audit) => (
              <div
                key={audit.id}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={audit.eventStatus} />
                  <span className="text-slate-500 tabular-nums">
                    {formatDateTime(audit.eventTimestamp)}
                  </span>
                </div>
                {audit.eventDetails && (
                  <p className="mt-1.5 text-slate-700">{audit.eventDetails}</p>
                )}
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  Thread: {audit.threadName} · Duration: {formatDurationMs(audit.durationMs)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
