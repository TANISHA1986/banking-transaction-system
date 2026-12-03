import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart2 } from 'lucide-react';
import { formatCompactINR, formatCount, formatINR, formatShortDate } from '../../utils/formatters';
import { EmptyState } from '../ui/EmptyState';

function TrendsTooltip({ active, payload, label, metricMode }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-slate-900">{formatShortDate(label)}</p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-5">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {metricMode === 'volume' ? formatINR(entry.value) : formatCount(entry.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DailyTrendsChart({ data = [] }) {
  const [metricMode, setMetricMode] = useState('count');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Daily Transaction Trends</h2>
          <p className="text-xs text-slate-500">
            {metricMode === 'count'
              ? 'Daily successful vs. failed or rejected ledger executions'
              : 'Daily settled INR volume across deposits, withdrawals, and transfers'}
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMetricMode('count')}
            className={`rounded-md px-3 py-1 font-medium transition-colors ${
              metricMode === 'count'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Transactions
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('volume')}
            className={`rounded-md px-3 py-1 font-medium transition-colors ${
              metricMode === 'volume'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Volume (₹)
          </button>
        </div>
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={BarChart2}
          title="No daily trend data"
          description="No transactions were found in the selected date window."
        />
      ) : (
        <div className="h-72 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="navyTrendGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0B1F3A" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#0B1F3A" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="goldTrendGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#C59B27" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#C59B27" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatShortDate}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={metricMode === 'volume' ? formatCompactINR : formatCount}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
                width={metricMode === 'volume' ? 68 : 42}
              />
              <Tooltip content={<TrendsTooltip metricMode={metricMode} />} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              {metricMode === 'count' ? (
                <>
                  <Area
                    type="monotone"
                    dataKey="successfulCount"
                    name="Successful"
                    stroke="#059669"
                    strokeWidth={2}
                    fill="url(#navyTrendGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="failedOrRejectedCount"
                    name="Failed / Rejected"
                    stroke="#DC2626"
                    strokeWidth={2}
                    fillOpacity={0.08}
                    fill="#DC2626"
                  />
                </>
              ) : (
                <>
                  <Area
                    type="monotone"
                    dataKey="depositAmount"
                    name="Deposits"
                    stroke="#0B1F3A"
                    strokeWidth={2}
                    fill="url(#navyTrendGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="transferAmount"
                    name="Transfers"
                    stroke="#C59B27"
                    strokeWidth={2}
                    fill="url(#goldTrendGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="withdrawalAmount"
                    name="Withdrawals"
                    stroke="#475569"
                    strokeWidth={2}
                    fillOpacity={0.05}
                    fill="#475569"
                  />
                </>
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
