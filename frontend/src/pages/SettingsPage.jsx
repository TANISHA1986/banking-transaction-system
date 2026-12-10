import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { adminUsersApi } from '../api/adminUsersApi';
import { authApi } from '../api/authApi';
import { API_BASE_URL } from '../api/client';
import { systemApi } from '../api/systemApi';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorState } from '../components/ui/ErrorState';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../context/AuthContext';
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
  const { user } = useAuth();
  const { addToast } = useToast();
  const isAdmin = user?.role === 'ADMIN';

  const [prefs, setPrefs] = useState(loadPreferences);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  // Admin / Operator Change Password state
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmNewPwd, setShowConfirmNewPwd] = useState(false);
  const [pwdSubmitError, setPwdSubmitError] = useState(null);
  const [pwdSuccess, setPwdSuccess] = useState('');

  // Admin Provision Staff Account state
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [showCreateConfirmPwd, setShowCreateConfirmPwd] = useState(false);
  const [createSubmitError, setCreateSubmitError] = useState(null);
  const [createSuccess, setCreateSuccess] = useState('');
  const [staffUsers, setStaffUsers] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState(null);
  const [togglingUserId, setTogglingUserId] = useState(null);

  const {
    register: registerPwd,
    handleSubmit: handlePwdSubmit,
    getValues: getPwdValues,
    setError: setPwdFieldError,
    reset: resetPwdForm,
    formState: { errors: pwdErrors, isSubmitting: pwdSubmitting },
  } = useForm({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const {
    register: registerUser,
    handleSubmit: handleCreateUserSubmit,
    getValues: getUserValues,
    setError: setUserFieldError,
    reset: resetCreateUserForm,
    formState: { errors: createErrors, isSubmitting: createSubmitting },
  } = useForm({
    defaultValues: {
      username: '',
      fullName: '',
      email: '',
      role: 'OPERATOR',
      password: '',
      confirmPassword: '',
    },
  });

  const loadStaffUsers = useCallback(async () => {
    if (!isAdmin) return;
    setStaffLoading(true);
    setStaffError(null);
    try {
      const list = await adminUsersApi.listUsers();
      setStaffUsers(Array.isArray(list) ? list : []);
    } catch (err) {
      setStaffError(err);
    } finally {
      setStaffLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadStaffUsers();
  }, [loadStaffUsers]);

  const onChangePasswordSubmit = async (values) => {
    setPwdSubmitError(null);
    setPwdSuccess('');
    if (values.newPassword !== values.confirmPassword) {
      setPwdFieldError('confirmPassword', {
        type: 'validate',
        message: 'Passwords do not match.',
      });
      return;
    }
    try {
      const res = await authApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      const msg = res?.message || 'Password updated successfully.';
      setPwdSuccess(msg);
      resetPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      addToast({ type: 'success', title: 'Password Updated', message: msg });
    } catch (err) {
      if (err?.validationErrors && typeof err.validationErrors === 'object') {
        Object.entries(err.validationErrors).forEach(([field, msg]) => {
          if (['currentPassword', 'newPassword', 'confirmPassword'].includes(field)) {
            setPwdFieldError(field, { type: 'server', message: msg });
          }
        });
      }
      setPwdSubmitError(err?.message || 'Unable to update password.');
    }
  };

  const onCreateAdminOrOperatorSubmit = async (values) => {
    setCreateSubmitError(null);
    setCreateSuccess('');
    if (values.password !== values.confirmPassword) {
      setUserFieldError('confirmPassword', {
        type: 'validate',
        message: 'Passwords do not match.',
      });
      return;
    }
    try {
      const created = await adminUsersApi.createUser({
        username: values.username.trim(),
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        role: values.role,
        password: values.password,
        confirmPassword: values.confirmPassword,
      });
      const msg = `Provisioned ${created.role} account '${created.username}'.`;
      setCreateSuccess(msg);
      resetCreateUserForm({
        username: '',
        fullName: '',
        email: '',
        role: 'OPERATOR',
        password: '',
        confirmPassword: '',
      });
      addToast({ type: 'success', title: 'User Created', message: msg });
      await loadStaffUsers();
    } catch (err) {
      if (err?.validationErrors && typeof err.validationErrors === 'object') {
        Object.entries(err.validationErrors).forEach(([field, msg]) => {
          if (['username', 'fullName', 'email', 'role', 'password', 'confirmPassword'].includes(field)) {
            setUserFieldError(field, { type: 'server', message: msg });
          }
        });
      }
      setCreateSubmitError(err?.message || 'Unable to provision staff account.');
    }
  };

  const handleToggleUserStatus = async (staff) => {
    setTogglingUserId(staff.id);
    try {
      const updated = await adminUsersApi.updateUserStatus(staff.id, !staff.enabled);
      addToast({
        type: 'success',
        title: 'User Status Updated',
        message: `${updated.username} is now ${updated.enabled ? 'enabled' : 'disabled'}.`,
      });
      await loadStaffUsers();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Status Change Failed',
        message: err.message,
      });
    } finally {
      setTogglingUserId(null);
    }
  };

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

      {/* Security & Access Management (Confirm Password belongs in password setup/update, never login) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Update Account Password */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#C59B27]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Change Account Password</h2>
              <p className="text-xs text-slate-500">
                Verify your current password and confirm your new BCrypt-hashed credential.
              </p>
            </div>
          </div>

          {pwdSubmitError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p>{pwdSubmitError}</p>
            </div>
          )}

          {pwdSuccess && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <p>{pwdSuccess}</p>
            </div>
          )}

          <form onSubmit={handlePwdSubmit(onChangePasswordSubmit)} className="mt-4 space-y-3.5" noValidate>
            <div>
              <label htmlFor="settings-current-pwd" className="block text-xs font-semibold text-slate-700">
                Current Password
              </label>
              <div className="relative mt-1">
                <input
                  id="settings-current-pwd"
                  type={showCurrentPwd ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter current password"
                  {...registerPwd('currentPassword', { required: 'Current password is required' })}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPwd((p) => !p)}
                  aria-label={showCurrentPwd ? 'Hide current password' : 'Show current password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  {showCurrentPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {pwdErrors.currentPassword && (
                <p className="mt-1 text-xs text-red-600">{pwdErrors.currentPassword.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="settings-new-pwd" className="block text-xs font-semibold text-slate-700">
                New Password
              </label>
              <div className="relative mt-1">
                <input
                  id="settings-new-pwd"
                  type={showNewPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  {...registerPwd('newPassword', {
                    required: 'New password is required',
                    minLength: { value: 8, message: 'Password must be at least 8 characters' },
                    maxLength: { value: 128, message: 'Password cannot exceed 128 characters' },
                  })}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((p) => !p)}
                  aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {pwdErrors.newPassword && (
                <p className="mt-1 text-xs text-red-600">{pwdErrors.newPassword.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="settings-confirm-new-pwd" className="block text-xs font-semibold text-slate-700">
                Confirm New Password
              </label>
              <div className="relative mt-1">
                <input
                  id="settings-confirm-new-pwd"
                  type={showConfirmNewPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  {...registerPwd('confirmPassword', {
                    required: 'Confirm password is required',
                    validate: (val) => val === getPwdValues('newPassword') || 'Passwords do not match.',
                  })}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmNewPwd((p) => !p)}
                  aria-label={showConfirmNewPwd ? 'Hide confirm new password' : 'Show confirm new password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  {showConfirmNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {pwdErrors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600">{pwdErrors.confirmPassword.message}</p>
              )}
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={pwdSubmitting}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 text-xs font-semibold text-white hover:bg-[#132B4C] disabled:opacity-60"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#C59B27]" />
                {pwdSubmitting ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </section>

        {/* ADMIN-Only Provisioning Card */}
        {isAdmin ? (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#C59B27]">
                <UserPlus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Provision Admin / Operator Account
                </h2>
                <p className="text-xs text-slate-500">
                  ADMIN-only internal provisioning (public admin signup remains disabled).
                </p>
              </div>
            </div>

            {createSubmitError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <p>{createSubmitError}</p>
              </div>
            )}

            {createSuccess && (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <p>{createSuccess}</p>
              </div>
            )}

            <form
              onSubmit={handleCreateUserSubmit(onCreateAdminOrOperatorSubmit)}
              className="mt-4 space-y-3"
              noValidate
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="admin-create-username" className="block text-xs font-semibold text-slate-700">
                    Username
                  </label>
                  <input
                    id="admin-create-username"
                    type="text"
                    placeholder="e.g. ops.meera"
                    {...registerUser('username', {
                      required: 'Username is required',
                      minLength: { value: 3, message: 'Username must be at least 3 characters' },
                      maxLength: { value: 64, message: 'Username cannot exceed 64 characters' },
                      pattern: {
                        value: /^[a-zA-Z0-9._-]+$/,
                        message: 'Only letters, digits, dots, underscores, and hyphens allowed',
                      },
                    })}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                  {createErrors.username && (
                    <p className="mt-1 text-xs text-red-600">{createErrors.username.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="admin-create-role" className="block text-xs font-semibold text-slate-700">
                    Role
                  </label>
                  <select
                    id="admin-create-role"
                    {...registerUser('role', { required: 'Role is required' })}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  >
                    <option value="OPERATOR">OPERATOR</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="admin-create-fullName" className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="admin-create-fullName"
                    type="text"
                    placeholder="e.g. Meera Joshi"
                    {...registerUser('fullName', {
                      required: 'Full name is required',
                      maxLength: { value: 100, message: 'Full name cannot exceed 100 characters' },
                    })}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                  {createErrors.fullName && (
                    <p className="mt-1 text-xs text-red-600">{createErrors.fullName.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="admin-create-email" className="block text-xs font-semibold text-slate-700">
                    Email
                  </label>
                  <input
                    id="admin-create-email"
                    type="email"
                    placeholder="e.g. meera@bankcore.local"
                    {...registerUser('email', {
                      required: 'Email is required',
                      pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' },
                    })}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                  {createErrors.email && (
                    <p className="mt-1 text-xs text-red-600">{createErrors.email.message}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="admin-create-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <div className="relative mt-1">
                  <input
                    id="admin-create-password"
                    type={showCreatePwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    {...registerUser('password', {
                      required: 'Password is required',
                      minLength: { value: 8, message: 'Password must be at least 8 characters' },
                      maxLength: { value: 128, message: 'Password cannot exceed 128 characters' },
                    })}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePwd((p) => !p)}
                    aria-label={showCreatePwd ? 'Hide staff password' : 'Show staff password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showCreatePwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {createErrors.password && (
                  <p className="mt-1 text-xs text-red-600">{createErrors.password.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="admin-create-confirmPassword" className="block text-xs font-semibold text-slate-700">
                  Confirm Password
                </label>
                <div className="relative mt-1">
                  <input
                    id="admin-create-confirmPassword"
                    type={showCreateConfirmPwd ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    {...registerUser('confirmPassword', {
                      required: 'Confirm password is required',
                      validate: (val) => val === getUserValues('password') || 'Passwords do not match.',
                    })}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-xs text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreateConfirmPwd((p) => !p)}
                    aria-label={showCreateConfirmPwd ? 'Hide staff confirm password' : 'Show staff confirm password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showCreateConfirmPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                {createErrors.confirmPassword && (
                  <p className="mt-1 text-xs text-red-600">{createErrors.confirmPassword.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={createSubmitting}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 text-xs font-semibold text-white hover:bg-[#132B4C] disabled:opacity-60"
              >
                <UserPlus className="h-3.5 w-3.5 text-[#C59B27]" />
                {createSubmitting ? 'Creating Account...' : 'Create Staff Account'}
              </button>
            </form>

            {staffUsers.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700">Provisioned Portal Accounts</h3>
                  <button
                    type="button"
                    disabled={staffLoading}
                    onClick={loadStaffUsers}
                    className="text-[11px] font-medium text-[#0B1F3A] hover:underline"
                  >
                    Refresh
                  </button>
                </div>
                {staffError && <ErrorState title="Could not load users" error={staffError} />}
                <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-xs">
                  {staffUsers.map((u) => (
                    <div key={u.id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-semibold text-slate-900">{u.username}</span>{' '}
                        <span className="text-[11px] text-slate-500">({u.role})</span>
                      </div>
                      <button
                        type="button"
                        disabled={togglingUserId === u.id}
                        onClick={() => handleToggleUserStatus(u)}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {u.enabled ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-6 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0B1F3A]" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Administrator Provisioning Restricted</h2>
              <p className="mt-1">
                Creating or disabling staff accounts requires <span className="font-mono font-semibold">ADMIN</span>{' '}
                role privileges. Public administrator registration is disabled by BankCore security policy.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
