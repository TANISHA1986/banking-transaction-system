import { useCallback, useEffect, useState } from 'react';
import { Activity, Cpu, Database, Gauge, RefreshCw, ShieldAlert } from 'lucide-react';
import { systemApi } from '../../api/systemApi';
import { StatCard } from '../ui/StatCard';
import { StatusBadge } from '../ui/StatusBadge';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { ErrorState } from '../ui/ErrorState';
import { formatCount, formatDateTime } from '../../utils/formatters';

export function AdminTelemetryPanel() {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await systemApi.getMetrics();
      setMetrics(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  if (loading) return <LoadingSkeleton variant="cards" count={4} />;
  if (error) return <ErrorState title="Unable to fetch live system telemetry" error={error} onRetry={loadMetrics} />;
  if (!metrics) return null;

  const pool = metrics.workerPool;
  const hikari = metrics.connectionPool;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2.5 text-xs">
          <StatusBadge status={metrics.status} showDot />
          <span className="font-semibold text-slate-900">{metrics.applicationName}</span>
          <span className="text-slate-500">Java {metrics.javaVersion}</span>
          <span className="text-slate-400 tabular-nums">· {formatDateTime(metrics.timestamp)}</span>
        </div>
        <button
          type="button"
          onClick={loadMetrics}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Telemetry
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Active Worker Threads"
          value={formatCount(pool?.activeThreads)}
          sublabel={`Pool ${formatCount(pool?.currentPoolSize)} / Max ${formatCount(pool?.maxPoolSize)}`}
          icon={Cpu}
          tone="navy"
        />
        <StatCard
          label="Thread Pool Size"
          value={`${formatCount(pool?.currentPoolSize)} / ${formatCount(pool?.maxPoolSize)}`}
          sublabel={`Core: ${formatCount(pool?.corePoolSize)}`}
          icon={Activity}
          tone="gold"
        />
        <StatCard
          label="Queue Size"
          value={`${formatCount(pool?.queuedTasks)} / ${formatCount(pool?.queueCapacity)}`}
          sublabel={`Remaining: ${formatCount(pool?.remainingQueueCapacity)}`}
          icon={Gauge}
          tone="slate"
        />
        <StatCard
          label="Completed Tasks"
          value={formatCount(pool?.completedTasks)}
          sublabel="Executed since startup"
          icon={Activity}
          tone="emerald"
        />
        <StatCard
          label="Rejected Tasks"
          value={formatCount(pool?.rejectedTasks)}
          sublabel="Pool saturation rejections"
          icon={ShieldAlert}
          tone={(pool?.rejectedTasks || 0) > 0 ? 'crimson' : 'slate'}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#0B1F3A]" />
            <h3 className="text-sm font-semibold text-slate-900">HikariCP Connection Pool</h3>
          </div>
          <span className="font-mono text-xs text-slate-500">{hikari?.poolName}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ['Active', hikari?.activeConnections],
            ['Idle', hikari?.idleConnections],
            ['Total', hikari?.totalConnections],
            ['Awaiting', hikari?.awaitingThreads],
            ['Max Pool', hikari?.maxPoolSize],
          ].map(([label, val]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5">
              <p className="text-[11px] font-medium text-slate-500 uppercase">{label}</p>
              <p className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
                {formatCount(val)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
