import { useState } from 'react';
import { CheckCircle2, RefreshCw, RotateCcw, Save, Server } from 'lucide-react';
import { API_BASE_URL } from '../api/client';
import { systemApi } from '../api/systemApi';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorState } from '../components/ui/ErrorState';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../context/ToastContext';

const STORAGE_KEY = 'bankcore_ui_prefs';

const DEFAULT_PREFS = {
  defaultPageSize: 20,
  confirmBeforeTransactions: true,
  compactTables: false,
};

function loadPreferences() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function SettingsPage() {
  const { addToast } = useToast();
  const [prefs, setPrefs] = useState(loadPreferences);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  const handleSavePrefs = (e) => {
    e.preventDefault();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    addToast({
      type: 'success',
      title: 'Preferences Saved',
      message: 'Operator display preferences saved locally.',
    });
  };

  const handleResetPrefs = () => {
    setPrefs(DEFAULT_PREFS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_PREFS));
    addToast({
      type: 'info',
      title: 'Defaults Restored',
      message: 'UI preferences reset to institutional defaults.',
    });
  };

  const handleTestBackend = async () => {
    setTesting(true);
    setError(null);
    try {
      const data = await systemApi.getHealth();
      setHealth(data);
      addToast({
        type: 'success',
        title: 'API Connection Verified',
        message: `${data.application} responded with status ${data.status}.`,
      });
    } catch (err) {
      setError(err);
      setHealth(null);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings"
        subtitle="Backend API connectivity diagnostics and operator console display preferences."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Settings' }]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Backend Connectivity Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#C59B27]">
                <Server className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Spring Boot API Connection
                </h2>
                <p className="text-xs text-slate-500">Active REST endpoint configuration</p>
              </div>
            </div>
            <button
              type="button"
              disabled={testing}
              onClick={handleTestBackend}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#132B4C] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
              Test Connection
            </button>
          </div>

          <dl className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/60 text-xs">
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="font-medium text-slate-500">API Base URL</dt>
              <dd className="font-mono font-semibold text-slate-800">{API_BASE_URL}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="font-medium text-slate-500">Currency Display Standard</dt>
              <dd className="font-semibold text-slate-800">INR (₹ · en-IN Tabular)</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="font-medium text-slate-500">Request Timeout</dt>
              <dd className="font-semibold text-slate-800 tabular-nums">15,000 ms</dd>
            </div>
          </dl>

          {health && (
            <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>
                  <strong>{health.application}</strong> — {health.message}
                </span>
              </div>
              <StatusBadge status={health.status} showDot />
            </div>
          )}

          {error && (
            <div className="mt-4">
              <ErrorState
                title="Health probe failed"
                error={error}
                onRetry={handleTestBackend}
              />
            </div>
          )}
        </section>

        {/* Client Operator Preferences */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Operator Console Preferences</h2>
          <p className="mt-1 text-xs text-slate-500">
            Stored locally in this browser; never alters database state or backend policies.
          </p>

          <form onSubmit={handleSavePrefs} className="mt-5 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Default Ledger Page Size</span>
              <select
                value={prefs.defaultPageSize}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, defaultPageSize: Number(e.target.value) }))
                }
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-[#0B1F3A] focus:outline-none"
              >
                {[10, 20, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size} rows per page
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5">
              <input
                type="checkbox"
                checked={prefs.confirmBeforeTransactions}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, confirmBeforeTransactions: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B1F3A] focus:ring-[#0B1F3A]"
              />
              <div>
                <span className="block text-sm font-medium text-slate-800">
                  Require confirmation dialog on fund movements
                </span>
                <span className="text-xs text-slate-500">
                  Prompts before executing deposits, withdrawals, transfers, or account freezes.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5">
              <input
                type="checkbox"
                checked={prefs.compactTables}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, compactTables: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B1F3A] focus:ring-[#0B1F3A]"
              />
              <div>
                <span className="block text-sm font-medium text-slate-800">
                  Compact ledger row density
                </span>
                <span className="text-xs text-slate-500">
                  Reduces vertical padding in dense analytical tables.
                </span>
              </div>
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleResetPrefs}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Defaults
              </button>
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 text-xs font-medium text-white transition-colors hover:bg-[#132B4C]"
              >
                <Save className="h-3.5 w-3.5" />
                Save Preferences
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
