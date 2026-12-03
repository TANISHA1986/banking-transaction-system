export function DataTable({
  columns,
  data = [],
  rowKey,
  onRowClick,
  emptyState = null,
  compact = false,
}) {
  if (!data || data.length === 0) {
    return emptyState || (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-500">
        No records available.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left">
          <thead className="bg-slate-50/90">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`${
                    compact ? 'px-4 py-2.5' : 'px-5 py-3.5'
                  } text-[11px] font-semibold tracking-wider text-slate-500 uppercase whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {data.map((row, idx) => {
              const key = typeof rowKey === 'function' ? rowKey(row, idx) : row[rowKey] ?? idx;
              return (
                <tr
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={
                    onRowClick
                      ? 'cursor-pointer transition-colors hover:bg-slate-50/80'
                      : 'transition-colors hover:bg-slate-50/50'
                  }
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`${
                        compact ? 'px-4 py-2.5' : 'px-5 py-3.5'
                      } text-sm text-slate-700 ${
                        col.numeric ? 'tabular-nums' : ''
                      } ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      } ${col.cellClassName || ''}`}
                    >
                      {col.render ? col.render(row) : row[col.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
