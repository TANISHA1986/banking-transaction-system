import { AlertOctagon, RefreshCw } from 'lucide-react';

export function ErrorState({
  title = 'Unable to load banking data',
  error,
  onRetry,
}) {
  const message =
    typeof error === 'string'
      ? error
      : error?.message || 'An unexpected error occurred while communicating with the backend API.';

  const statusBadge = error?.status ? `HTTP ${error.status}` : error?.isNetworkError ? 'NETWORK' : null;

  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-white p-6 shadow-xs"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
            <AlertOctagon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
              {statusBadge && (
                <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 tabular-nums">
                  {statusBadge}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-600">{message}</p>
            {error?.path && (
              <p className="mt-1 font-mono text-xs text-slate-400">Endpoint: {error.path}</p>
            )}
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#132B4C]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Request
          </button>
        )}
      </div>
    </div>
  );
}
