const STATUS_STYLES = {
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  SENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UP: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  INACTIVE: 'bg-slate-100 text-slate-700 border-slate-300',
  NOT_APPLICABLE: 'bg-slate-100 text-slate-600 border-slate-200',
  REJECTED: 'bg-amber-50 text-amber-800 border-amber-200',
  FROZEN: 'bg-sky-50 text-sky-800 border-sky-200',
  DEGRADED: 'bg-amber-50 text-amber-800 border-amber-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  DEPOSIT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  WITHDRAWAL: 'bg-rose-50 text-rose-700 border-rose-200',
  TRANSFER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  SAVINGS: 'bg-slate-100 text-slate-700 border-slate-200',
  CURRENT: 'bg-[#FBF7EB] text-[#946F0F] border-[#C59B27]/30',
};

const DOT_STYLES = {
  SUCCESS: 'bg-emerald-500',
  APPROVED: 'bg-emerald-500',
  SENT: 'bg-emerald-500',
  ACTIVE: 'bg-emerald-500',
  UP: 'bg-emerald-500',
  FAILED: 'bg-red-500',
  INACTIVE: 'bg-slate-500',
  REJECTED: 'bg-amber-500',
  FROZEN: 'bg-sky-500',
  DEGRADED: 'bg-amber-500',
  PENDING: 'bg-amber-500',
};

export function StatusBadge({ status, showDot = false, className = '' }) {
  const key = String(status || 'UNKNOWN').toUpperCase();
  const badgeStyle = STATUS_STYLES[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  const dotStyle = DOT_STYLES[key];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide whitespace-nowrap ${badgeStyle} ${className}`}
    >
      {showDot && dotStyle && (
        <span className={`h-1.5 w-1.5 rounded-full ${dotStyle}`} aria-hidden="true" />
      )}
      {key.replace(/_/g, ' ')}
    </span>
  );
}
