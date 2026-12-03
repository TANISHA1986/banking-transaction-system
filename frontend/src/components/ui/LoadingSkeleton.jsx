export function LoadingSkeleton({ variant = 'cards', count = 4 }) {
  if (variant === 'table') {
    return (
      <div className="animate-pulse overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="h-3 w-48 rounded bg-slate-200" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: count }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="h-3.5 w-1/4 rounded bg-slate-200" />
              <div className="h-3.5 w-1/5 rounded bg-slate-100" />
              <div className="h-3.5 w-1/6 rounded bg-slate-200" />
              <div className="h-5 w-20 rounded-full bg-slate-100" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'chart') {
    return (
      <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-5">
        <div className="h-4 w-44 rounded bg-slate-200" />
        <div className="mt-2 h-3 w-64 rounded bg-slate-100" />
        <div className="mt-6 h-60 rounded-lg bg-slate-100/80" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="animate-pulse rounded-xl border border-slate-200 bg-white p-5"
        >
          <div className="flex items-start justify-between">
            <div className="space-y-3">
              <div className="h-3 w-28 rounded bg-slate-200" />
              <div className="h-7 w-24 rounded bg-slate-200" />
              <div className="h-2.5 w-32 rounded bg-slate-100" />
            </div>
            <div className="h-10 w-10 rounded-lg bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
