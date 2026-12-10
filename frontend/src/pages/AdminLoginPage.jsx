import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { AlertCircle, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthPortalShell } from '../components/auth/AuthPortalShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const ADMIN_ALLOWED_ROLES = new Set(['ADMIN', 'OPERATOR']);

export function AdminLoginPage() {
  const {
    isAuthenticated,
    user,
    initializing,
    sessionExpired,
    clearSessionExpired,
    login,
    logout,
  } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      username: '',
      password: '',
    },
  });

  if (!initializing && isAuthenticated && user) {
    if (ADMIN_ALLOWED_ROLES.has(user.role)) {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/customer/dashboard" replace />;
  }

  const onSubmit = async (values) => {
    setAuthError(null);
    clearSessionExpired();
    try {
      const loggedInUser = await login({
        username: values.username.trim(),
        password: values.password,
      });

      if (!loggedInUser || !ADMIN_ALLOWED_ROLES.has(loggedInUser.role)) {
        await logout();
        setAuthError(
          'Access denied: customer accounts cannot sign into the Admin Portal. Please use the Customer Portal instead.'
        );
        return;
      }

      addToast({
        type: 'success',
        title: 'Admin Session Started',
        message: `Signed in as ${loggedInUser.fullName || loggedInUser.username} (${loggedInUser.role}).`,
      });

      const fromPath = location.state?.from;
      const target =
        typeof fromPath === 'string' &&
        fromPath.startsWith('/') &&
        !fromPath.startsWith('/customer') &&
        fromPath !== '/'
          ? fromPath
          : '/admin';
      navigate(target, { replace: true });
    } catch (err) {
      setAuthError(err?.message || 'Unable to sign in with the provided credentials.');
    }
  };

  return (
    <AuthPortalShell
      portalLabel="Admin & Operations Portal"
      title="Administrator Sign In"
      subtitle="Enter authorized administrator or operations credentials to open the BankCore control plane."
      footer={
        <span>
          Customer looking for personal banking?{' '}
          <Link to="/customer/login" className="font-semibold text-[#0B1F3A] hover:underline">
            Go to Customer Login
          </Link>
        </span>
      }
    >
      {sessionExpired && !authError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <p>Your previous session expired or was signed out. Please authenticate again.</p>
        </div>
      )}

      {authError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <p>{authError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label htmlFor="admin-username" className="block text-xs font-semibold text-slate-700">
            Admin Username
          </label>
          <input
            id="admin-username"
            type="text"
            autoComplete="username"
            placeholder="e.g. bankcore.admin"
            aria-invalid={Boolean(errors.username)}
            {...register('username', {
              required: 'Username is required',
              maxLength: { value: 64, message: 'Username cannot exceed 64 characters' },
            })}
            className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
          />
          {errors.username && (
            <p className="mt-1 text-xs text-red-600">{errors.username.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="admin-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter administrator password"
              aria-invalid={Boolean(errors.password)}
              {...register('password', {
                required: 'Password is required',
                maxLength: { value: 128, message: 'Password cannot exceed 128 characters' },
              })}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && (
            <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#132B4C] disabled:opacity-60"
        >
          <Lock className="h-4 w-4 text-[#C59B27]" />
          {isSubmitting ? 'Signing In...' : 'Sign In to Admin Portal'}
        </button>
      </form>

      <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[11px] text-slate-600">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0B1F3A]" />
        <p>
          Public administrator registration is disabled. Admin accounts are provisioned strictly via
          server configuration or an existing administrator, and password creation or updates with
          confirmation occur inside the authenticated Admin Settings console.
        </p>
      </div>
    </AuthPortalShell>
  );
}
