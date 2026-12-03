import { useState } from 'react';
import { Layers, Plus, Trash2 } from 'lucide-react';
import { transactionsApi } from '../../api/transactionsApi';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { ErrorState } from '../ui/ErrorState';
import { formatCount, formatDurationMs, formatINR } from '../../utils/formatters';

function createEmptyItem(index) {
  return {
    transactionId: `BATCH-ITEM-${Date.now().toString(36).toUpperCase()}-${index}`,
    type: 'DEPOSIT',
    sourceAccountId: '',
    destinationAccountId: '',
    amount: '100.00',
    description: 'Batch operation',
  };
}

export function BatchExecutionModal({ open, onClose, onCompleted }) {
  const { addToast } = useToast();
  const [batchId, setBatchId] = useState(`BATCH-${Date.now().toString(36).toUpperCase()}`);
  const [items, setItems] = useState([createEmptyItem(1)]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const updateItem = (idx, field, value) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const updated = { ...item, [field]: value };
        if (field === 'type') {
          if (value === 'DEPOSIT') updated.sourceAccountId = '';
          if (value === 'WITHDRAWAL') updated.destinationAccountId = '';
        }
        return updated;
      })
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setResult(null);

    const payload = {
      batchId: batchId.trim() || undefined,
      transactions: items.map((item) => ({
        transactionId: item.transactionId.trim() || undefined,
        type: item.type,
        sourceAccountId: item.sourceAccountId ? Number(item.sourceAccountId) : null,
        destinationAccountId: item.destinationAccountId ? Number(item.destinationAccountId) : null,
        amount: Number(item.amount),
        description: item.description?.trim() || undefined,
      })),
    };

    try {
      const res = await transactionsApi.processBatch(payload);
      setResult(res);
      addToast({
        type: res.failed > 0 || res.rejected > 0 ? 'info' : 'success',
        title: `Batch ${res.batchId} Completed`,
        message: `${res.successful}/${res.totalSubmitted} succeeded at ${res.tps} TPS.`,
      });
      onCompleted?.();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title="Concurrent Batch Execution"
      subtitle="Dispatches up to 1,000 items to TransactionThreadPoolExecutor via POST /api/transactions/batch."
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorState title="Batch submission failed" error={error} />}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <label className="block flex-1">
            <span className="text-xs font-semibold text-slate-700">Batch ID</span>
            <input
              type="text"
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, createEmptyItem(prev.length + 1)])}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Item
          </button>
        </div>

        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
          {items.map((item, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-3">
                <label className="text-[10px] font-semibold text-slate-500 uppercase">Type</label>
                <select
                  value={item.type}
                  onChange={(e) => updateItem(idx, 'type', e.target.value)}
                  className="mt-1 h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="DEPOSIT">DEPOSIT</option>
                  <option value="WITHDRAWAL">WITHDRAWAL</option>
                  <option value="TRANSFER">TRANSFER</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold text-slate-500 uppercase">
                  Source ID
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={item.type === 'DEPOSIT'}
                  value={item.sourceAccountId}
                  onChange={(e) => updateItem(idx, 'sourceAccountId', e.target.value)}
                  placeholder="—"
                  className="mt-1 h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold text-slate-500 uppercase">
                  Dest ID
                </label>
                <input
                  type="number"
                  min="1"
                  disabled={item.type === 'WITHDRAWAL'}
                  value={item.destinationAccountId}
                  onChange={(e) => updateItem(idx, 'destinationAccountId', e.target.value)}
                  placeholder="—"
                  className="mt-1 h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold text-slate-500 uppercase">
                  Amount
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={item.amount}
                  onChange={(e) => updateItem(idx, 'amount', e.target.value)}
                  className="mt-1 h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold text-slate-500 uppercase">
                  TXN ID
                </label>
                <input
                  type="text"
                  value={item.transactionId}
                  onChange={(e) => updateItem(idx, 'transactionId', e.target.value)}
                  className="mt-1 h-8 w-full rounded border border-slate-200 bg-white px-2 font-mono text-[11px]"
                />
              </div>
              <div className="flex items-end justify-end sm:col-span-1">
                <button
                  type="button"
                  disabled={items.length <= 1}
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remove batch item"
                  className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#132B4C] disabled:opacity-60"
          >
            <Layers className="h-3.5 w-3.5 text-[#C59B27]" />
            {submitting ? 'Dispatching Batch...' : `Execute Batch (${items.length})`}
          </button>
        </div>

        {result && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
              <div>
                <p className="text-slate-500">Submitted</p>
                <p className="font-semibold text-slate-900 tabular-nums">
                  {formatCount(result.totalSubmitted)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Successful</p>
                <p className="font-semibold text-emerald-700 tabular-nums">
                  {formatCount(result.successful)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Failed</p>
                <p className="font-semibold text-red-700 tabular-nums">
                  {formatCount(result.failed)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Duration</p>
                <p className="font-semibold text-slate-900 tabular-nums">
                  {formatDurationMs(result.durationMs)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Throughput</p>
                <p className="font-semibold text-[#0B1F3A] tabular-nums">{result.tps} TPS</p>
              </div>
            </div>

            {Array.isArray(result.results) && result.results.length > 0 && (
              <div className="max-h-40 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                {result.results.map((r, i) => (
                  <div key={`${r.transactionId}-${i}`} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-800">{r.transactionId}</span>
                      {r.failureReason && (
                        <p className="truncate text-[11px] text-red-600">{r.failureReason}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="font-medium text-slate-800">{formatINR(r.amount)}</span>
                      <StatusBadge status={r.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
