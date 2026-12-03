export function StatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'navy',
  emphasis = false,
}) {
  const toneClasses = {
    navy: 'bg-[#0B1F3A]/8 text-[#0B1F3A] border-[#0B1F3A]/10',
    gold: 'bg-[#FBF7EB] text-[#A67F18] border-[#C59B27]/25',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    crimson: 'bg-red-50 text-red-700 border-red-200/70',
    amber: 'bg-amber-50 text-amber-700 border-amber-200/70',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <div
      className={`rounded-xl border bg-white p-5 shadow-xs transition-shadow hover:shadow-sm ${
        emphasis ? 'border-[#C59B27]/40 ring-1 ring-[#C59B27]/15' : 'border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">{label}</p>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {value}
          </p>
          {sublabel && (
            <p className="mt-1.5 text-xs text-slate-500 tabular-nums">{sublabel}</p>
          )}
        </div>
        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
              toneClasses[tone] || toneClasses.navy
            }`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
