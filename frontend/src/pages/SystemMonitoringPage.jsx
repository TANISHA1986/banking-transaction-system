import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  Gauge,
  Layers,
  RefreshCw,
  Server,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { systemApi } from '../api/systemApi';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { ErrorState } from '../components/ui/ErrorState';
import { formatCount, formatDateTime } from '../utils/formatters';

function UtilizationBar({ label, current = 0, max = 1, toneClass = 'bg-[#0B1F3A]' }) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.min(100, Math.round((current / safeMax) * 100));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-semibold text-slate-900 tabular-nums">
          {formatCount(current)} / {formatCount(max)} ({pct}%)
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-300 ${toneClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function SystemMonitoringPage() {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [pollIntervalMs, setPollIntervalMs] = useState(10000);

  const loadMetrics = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const data = await systemApi.getMetrics();
      setMetrics(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics({ silent: false });
  }, [loadMetrics]);

  useEffect(() => {
    if (!pollIntervalMs) return undefined;
    const id = setInterval(() => {
      loadMetrics({ silent: true });
    }, pollIntervalMs);
    return () => clearInterval(id);
  }, [pollIntervalMs, loadMetrics]);

  const pool = metrics?.workerPool;
  const hikari = metrics?.connectionPool;

  const poolChartData = metrics
    ? [
        {
          resource: 'Worker Threads',
          active: pool?.activeThreads || 0,
          allocated: pool?.currentPoolSize || 0,
          capacity: pool?.maxPoolSize || 0,
        },
        {
          resource: 'Task Queue',
          active: pool?.queuedTasks || 0,
          allocated: pool?.queuedTasks || 0,
          capacity: pool?.queueCapacity || 0,
        },
        {
          resource: 'HikariCP Pool',
          active: hikari?.activeConnections || 0,
          allocated: hikari?.totalConnections || 0,
          capacity: hikari?.maxPoolSize || 0,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Monitoring"
        subtitle="Live transaction thread-pool execution metrics and HikariCP database pool telemetry."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'System Monitoring' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600">
              <span>Auto-poll</span>
              <select
                value={pollIntervalMs}
                onChange={(e) => setPollIntervalMs(Number(e.target.value))}
                className="border-none bg-transparent font-medium text-slate-800 focus:outline-none"
              >
                <option value={0}>Off</option>
                <option value={5000}>Every 5s</option>
                <option value={10000}>Every 10s</option>
                <option value={30000}>Every 30s</option>
              </select>
            </label>
            <button
              type="button"
              disabled={loading || refreshing}
              onClick={() => loadMetrics({ silent: Boolean(metrics) })}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#132B4C] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Telemetry
            </button>
          </div>
        }
      />

      {loading && (
        <div className="space-y-6">
          <LoadingSkeleton variant="cards" count={4} />
          <LoadingSkeleton variant="chart" />
        </div>
      )}

      {!loading && error && (
        <ErrorState
          title="Unable to load system telemetry"
          error={error}
          onRetry={() => loadMetrics({ silent: false })}
        />
      )}

      {!loading && !error && metrics && (
        <>
          {/* Runtime Banner */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1F3A] text-[#C59B27]">
                <Server className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {metrics.applicationName}
                  </h2>
                  <StatusBadge status={metrics.status} showDot />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Java Runtime {metrics.javaVersion || '—'} · Executor{' '}
                  {pool?.running ? 'Running' : 'Stopped'}
                </p>
              </div>
            </div>
            <div className="text-left text-xs text-slate-500 sm:text-right tabular-nums">
              <p className="font-medium text-slate-700">Server Snapshot</p>
              <p>{formatDateTime(metrics.timestamp)}</p>
            </div>
          </div>

          {/* Worker Pool KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Active Worker Threads"
              value={formatCount(pool?.activeThreads)}
              sublabel={`Pool size: ${formatCount(pool?.currentPoolSize)} (core ${formatCount(
                pool?.corePoolSize
              )} / max ${formatCount(pool?.maxPoolSize)})`}
              icon={Cpu}
              tone="navy"
            />
            <StatCard
              label="Current Pool Size"
              value={formatCount(pool?.currentPoolSize)}
              sublabel={`Configured bounds: ${formatCount(pool?.corePoolSize)}–${formatCount(
                pool?.maxPoolSize
              )} workers`}
              icon={Activity}
              tone="gold"
              emphasis
            />
            <StatCard
              label="Queued Tasks"
              value={formatCount(pool?.queuedTasks)}
              sublabel={`Total queue capacity: ${formatCount(pool?.queueCapacity)}`}
              icon={Layers}
              tone="slate"
            />
            <StatCard
              label="Remaining Queue Capacity"
              value={formatCount(pool?.remainingQueueCapacity)}
              sublabel="Available slots before backpressure rejection"
              icon={Gauge}
              tone="emerald"
            />
            <StatCard
              label="Completed Tasks"
              value={formatCount(pool?.completedTasks)}
              sublabel="Total tasks executed since startup"
              icon={CheckCircle2}
              tone="emerald"
            />
            <StatCard
              label="Rejected Tasks"
              value={formatCount(pool?.rejectedTasks)}
              sublabel="Tasks rejected due to pool + queue saturation"
              icon={ShieldAlert}
              tone={(pool?.rejectedTasks || 0) > 0 ? 'crimson' : 'slate'}
            />
          </div>

          {/* Capacity & HikariCP Panels */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    HikariCP Connection Pool
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pool name: <span className="font-mono">{hikari?.poolName || '—'}</span>
                  </p>
                </div>
                <Database className="h-5 w-5 text-[#0B1F3A]" />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium text-slate-500 uppercase">Active</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCount(hikari?.activeConnections)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium text-slate-500 uppercase">Idle</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCount(hikari?.idleConnections)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium text-slate-500 uppercase">Total</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCount(hikari?.totalConnections)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium text-slate-500 uppercase">Awaiting</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCount(hikari?.awaitingThreads)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 col-span-2">
                  <p className="text-[11px] font-medium text-slate-500 uppercase">Max Pool Size</p>
                  <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCount(hikari?.maxPoolSize)}
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
                <UtilizationBar
                  label="Active DB Connections"
                  current={hikari?.activeConnections}
                  max={hikari?.maxPoolSize}
                  toneClass="bg-[#0B1F3A]"
                />
                <UtilizationBar
                  label="Active Worker Threads"
                  current={pool?.activeThreads}
                  max={pool?.maxPoolSize}
                  toneClass="bg-[#C59B27]"
                />
                <UtilizationBar
                  label="Queue Occupancy"
                  current={pool?.queuedTasks}
                  max={pool?.queueCapacity}
                  toneClass="bg-emerald-600"
                />
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Resource Allocation Overview
                </h2>
                <p className="text-xs text-slate-500">
                  Active usage vs. allocated and configured ceiling capacity
                </p>
              </div>
              <div className="h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={poolChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="resource"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip />
                    <Bar dataKey="active" name="Active" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                    <Bar
                      dataKey="allocated"
                      name="Allocated"
                      fill="#C59B27"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar dataKey="capacity" name="Max Capacity" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
