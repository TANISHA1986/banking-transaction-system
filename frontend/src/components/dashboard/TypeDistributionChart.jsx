import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PieChart as PieIcon } from 'lucide-react';
import { formatCompactINR, formatCount, formatINR } from '../../utils/formatters';
import { EmptyState } from '../ui/EmptyState';

const TYPE_COLORS = {
  DEPOSIT: '#0B1F3A',
  WITHDRAWAL: '#475569',
  TRANSFER: '#C59B27',
};

function DistributionTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg">
      <p className="font-semibold text-slate-900">{row.transactionType}</p>
      <p className="mt-1 text-slate-600 tabular-nums">
        Count: <span className="font-semibold text-slate-900">{formatCount(row.count)}</span>
      </p>
      <p className="text-slate-600 tabular-nums">
        Volume: <span className="font-semibold text-slate-900">{formatINR(row.totalAmount)}</span>
      </p>
    </div>
  );
}

export function TypeDistributionChart({ data = [] }) {
  const chartData = data.map((item) => ({
    ...item,
    numericAmount: Number(item.totalAmount || 0),
  }));

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-slate-900">Transaction Type Distribution</h2>
        <p className="text-xs text-slate-500">
          Settled volume & execution share by operation type
        </p>
      </div>

      {chartData.length === 0 ? (
        <EmptyState
          icon={PieIcon}
          title="No type breakdown yet"
          description="Operation counts will appear once transactions are recorded."
        />
      ) : (
        <>
          <div className="h-52 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="transactionType"
                  tick={{ fontSize: 11, fill: '#475569', fontWeight: 500 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <Tooltip content={<DistributionTooltip />} />
                <Bar dataKey="numericAmount" radius={[6, 6, 0, 0]} maxBarSize={54}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.transactionType}
                      fill={TYPE_COLORS[entry.transactionType] || '#0B1F3A'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100 pt-2">
            {chartData.map((item) => (
              <div
                key={item.transactionType}
                className="flex items-center justify-between py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-xs"
                    style={{ backgroundColor: TYPE_COLORS[item.transactionType] || '#0B1F3A' }}
                  />
                  <span className="font-medium text-slate-700">{item.transactionType}</span>
                </div>
                <div className="text-right tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {formatINR(item.totalAmount)}
                  </span>
                  <span className="ml-2 text-slate-500">({formatCount(item.count)} txns)</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
