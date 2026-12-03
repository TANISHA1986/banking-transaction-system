import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatCount } from '../../utils/formatters';

export function Pagination({
  page = 0,
  size = 20,
  totalElements = 0,
  totalPages = 0,
  first = true,
  last = true,
  onPageChange,
  onSizeChange,
}) {
  const startItem = totalElements === 0 ? 0 : page * size + 1;
  const endItem = Math.min((page + 1) * size, totalElements);

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-xs text-slate-500 tabular-nums">
        Showing <span className="font-semibold text-slate-800">{formatCount(startItem)}</span>–
        <span className="font-semibold text-slate-800">{formatCount(endItem)}</span> of{' '}
        <span className="font-semibold text-slate-800">{formatCount(totalElements)}</span> records
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {onSizeChange && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-500">
            <span>Rows</span>
            <select
              value={size}
              onChange={(e) => onSizeChange(Number(e.target.value))}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 tabular-nums focus:border-[#0B1F3A] focus:outline-none"
            >
              {[10, 20, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={first || page <= 0}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <span className="px-2 text-xs font-medium text-slate-700 tabular-nums">
            Page {totalPages === 0 ? 0 : page + 1} of {totalPages}
          </span>
          <button
            type="button"
            disabled={last || page + 1 >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
