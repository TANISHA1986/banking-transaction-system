import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ShieldCheck } from 'lucide-react';
import { formatCount } from '../../utils/formatters';
import { EmptyState } from '../ui/EmptyState';

function StatusTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-900">{item.name}</p>
      <p className="text-slate-600 tabular-nums">{formatCount(item.value)} transactions</p>
    </div>
  );
}

export function StatusBreakdownCard({
  totalTransactions = 0,
  successfulTransactions = 0,
  failedTransactions = 0,
  rejectedTransactions = 0,
  activeAccounts = 0,
  frozenAccounts = 0,
  inactiveAccounts = 0,
}) {
  const statusData = [
    { name: 'Success', value: successfulTransactions, color: '#059669' },
    { name: 'Failed', value: failedTransactions, color: '#DC2626' },
    { name: 'Rejected', value: rejectedTransactions, color: '#D97706' },
  ].filter((d) => d.value > 0);

  const successRate =
    totalTransactions > 0 ? ((successfulTransactions / totalTransactions) * 100).toFixed(1) : '0.0';

  const accountTotal = activeAccounts + frozenAccounts + inactiveAccounts;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Execution & Account Health</h2>
          <p className="text-xs text-slate-500">Ledger outcome mix & account status spread</p>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
          {successRate}% success
        </span>
      </div>

      {totalTransactions === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No executions in window"
          description="Transaction status ratios appear when ledger activity exists."
        />
      ) : (
        <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
          <div className="h-44 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={46}
                  outerRadius={70}
                  paddingAngle={2}
                >
                  {statusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<StatusTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-3">
            {[
              { label: 'Successful', count: successfulTransactions, dot: 'bg-emerald-600' },
              { label: 'Failed', count: failedTransactions, dot: 'bg-red-600' },
              { label: 'Rejected', count: rejectedTransactions, dot: 'bg-amber-600' },
            ].map((row) => {
              const pct =
                totalTransactions > 0 ? ((row.count / totalTransactions) * 100).toFixed(1) : '0.0';
              return (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                    <span className={`h-2.5 w-2.5 rounded-full ${row.dot}`} />
                    {row.label}
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatCount(row.count)}{' '}
                    <span className="font-normal text-slate-500">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-4 border-t border-slate-100 pt-4">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold tracking-wider text-slate-500 uppercase">
            Account Portfolio Status
          </span>
          <span className="font-medium text-slate-700 tabular-nums">
            {formatCount(accountTotal)} accounts
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-2 py-2">
            <p className="text-[11px] font-medium text-emerald-700">Active</p>
            <p className="mt-0.5 text-sm font-semibold text-emerald-900 tabular-nums">
              {formatCount(activeAccounts)}
            </p>
          </div>
          <div className="rounded-lg border border-sky-200/80 bg-sky-50/60 px-2 py-2">
            <p className="text-[11px] font-medium text-sky-700">Frozen</p>
            <p className="mt-0.5 text-sm font-semibold text-sky-900 tabular-nums">
              {formatCount(frozenAccounts)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2">
            <p className="text-[11px] font-medium text-slate-600">Inactive</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
              {formatCount(inactiveAccounts)}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
