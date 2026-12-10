import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { AlertCircle, Eye, EyeOff, Lock, UserPlus } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthPortalShell } from '../components/auth/AuthPortalShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

function CustomerLoginForm({ onSwitchToSignup }) {
  const { login, logout, clearSessionExpired } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState(null);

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

  const onSubmit = async (values) => {
    setSubmitError(null);
    clearSessionExpired();
    try {
      const loggedUser = await login({
        username: values.username.trim(),
        password: values.password,
      });

      if (!loggedUser || loggedUser.role !== 'CUSTOMER') {
        await logout();
        setSubmitError(
          'Staff and administrator accounts must sign in through the Admin Portal.'
        );
        return;
      }

      addToast({
        type: 'success',
        title: 'Welcome Back',
        message: `Signed in as ${loggedUser.fullName || loggedUser.username}.`,
      });

      const fromPath = location.state?.from;
      const target =
        typeof fromPath === 'string' && fromPath.startsWith('/customer')
          ? fromPath
          : '/customer/dashboard';
      navigate(target, { replace: true });
    } catch (err) {
      setSubmitError(err?.message || 'Invalid username or password.');
    }
  };

  return (
    <>
      {submitError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <p>{submitError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label htmlFor="cust-login-username" className="block text-xs font-semibold text-slate-700">
            Username
          </label>
          <input
            id="cust-login-username"
            type="text"
            autoComplete="username"
            placeholder="e.g. alice.cust"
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
          <label htmlFor="cust-login-password" className="block text-xs font-semibold text-slate-700">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="cust-login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              aria-invalid={Boolean(errors.password)}
              {...register('password', {
                required: 'Password is required',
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
          {isSubmitting ? 'Signing In...' : 'Sign In to Customer Portal'}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-slate-500">
        New customer?{' '}
        <button
          type="button"
          onClick={onSwitchToSignup}
          className="font-semibold text-[#0B1F3A] hover:underline"
        >
          Create a customer account
        </button>
      </p>
    </>
  );
}

function CustomerSignupForm({ onSwitchToLogin }) {
  const { customerSignup, clearSessionExpired } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      username: '',
      fullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values) => {
    setSubmitError(null);
    clearSessionExpired();
    if (values.password !== values.confirmPassword) {
      setError('confirmPassword', {
        type: 'validate',
        message: 'Passwords do not match.',
      });
      return;
    }
    try {
      const createdUser = await customerSignup({
        username: values.username.trim(),
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        phone: values.phone.trim(),
        password: values.password,
        confirmPassword: values.confirmPassword,
      });

      addToast({
        type: 'success',
        title: 'Customer Account Created',
        message: `Welcome to BankCore, ${createdUser?.fullName || createdUser?.username}.`,
      });
      navigate('/customer/dashboard', { replace: true });
    } catch (err) {
      if (err?.validationErrors && typeof err.validationErrors === 'object') {
        Object.entries(err.validationErrors).forEach(([field, msg]) => {
          if (['username', 'fullName', 'email', 'phone', 'password', 'confirmPassword'].includes(field)) {
            setError(field, { type: 'server', message: msg });
          }
        });
      }
      setSubmitError(err?.message || 'Unable to complete customer registration.');
    }
  };

  return (
    <>
      {submitError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Registration Could Not Be Completed</p>
            <p className="mt-0.5">{submitError}</p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
        <div>
          <label htmlFor="cust-signup-username" className="block text-xs font-semibold text-slate-700">
            Username
          </label>
          <input
            id="cust-signup-username"
            type="text"
            autoComplete="username"
            placeholder="e.g. aarav.sharma"
            aria-invalid={Boolean(errors.username)}
            {...register('username', {
              required: 'Username is required',
              minLength: { value: 3, message: 'Username must be at least 3 characters' },
              maxLength: { value: 64, message: 'Username cannot exceed 64 characters' },
              pattern: {
                value: /^[a-zA-Z0-9._-]+$/,
                message: 'Only letters, digits, dots, underscores, and hyphens allowed',
              },
            })}
            className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
          />
          {errors.username && (
            <p className="mt-1 text-xs text-red-600">{errors.username.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="cust-signup-fullName" className="block text-xs font-semibold text-slate-700">
            Full Name
          </label>
          <input
            id="cust-signup-fullName"
            type="text"
            autoComplete="name"
            placeholder="e.g. Aarav Sharma"
            aria-invalid={Boolean(errors.fullName)}
            {...register('fullName', {
              required: 'Full name is required',
              maxLength: { value: 100, message: 'Full name cannot exceed 100 characters' },
            })}
            className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
          />
          {errors.fullName && (
            <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="cust-signup-email" className="block text-xs font-semibold text-slate-700">
            Email Address
          </label>
          <input
            id="cust-signup-email"
            type="email"
            autoComplete="email"
            placeholder="e.g. aarav@example.com"
            aria-invalid={Boolean(errors.email)}
            {...register('email', {
              required: 'Email is required',
              maxLength: { value: 150, message: 'Email cannot exceed 150 characters' },
              pattern: {
                value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                message: 'Enter a valid email address',
              },
            })}
            className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
          />
          {errors.email && (
            <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="cust-signup-phone" className="block text-xs font-semibold text-slate-700">
            Phone Number <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            id="cust-signup-phone"
            type="tel"
            autoComplete="tel"
            placeholder="10 to 15 digits"
            aria-invalid={Boolean(errors.phone)}
            {...register('phone', {
              validate: (val) => {
                const trimmed = (val || '').trim();
                if (!trimmed) return true;
                return /^[0-9]{10,15}$/.test(trimmed) || 'Phone must contain 10 to 15 digits';
              },
            })}
            className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
          />
          {errors.phone && (
            <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="cust-signup-password" className="block text-xs font-semibold text-slate-700">
            Password
          </label>
          <div className="relative mt-1">
            <input
              id="cust-signup-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              aria-invalid={Boolean(errors.password)}
              {...register('password', {
                required: 'Password is required',
                minLength: { value: 8, message: 'Password must be at least 8 characters' },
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

        <div>
          <label htmlFor="cust-signup-confirmPassword" className="block text-xs font-semibold text-slate-700">
            Confirm Password
          </label>
          <div className="relative mt-1">
            <input
              id="cust-signup-confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              aria-invalid={Boolean(errors.confirmPassword)}
              {...register('confirmPassword', {
                required: 'Confirm password is required',
                validate: (val) => val === getValues('password') || 'Passwords do not match.',
              })}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-10 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            >
              {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.confirmPassword && (
            <p className="mt-1 text-xs text-red-600">{errors.confirmPassword.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F3A] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#132B4C] disabled:opacity-60"
        >
          <UserPlus className="h-4 w-4 text-[#C59B27]" />
          {isSubmitting ? 'Creating Account...' : 'Create Customer Account'}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-slate-500">
        Already registered?{' '}
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="font-semibold text-[#0B1F3A] hover:underline"
        >
          Sign in instead
        </button>
      </p>
    </>
  );
}

export function CustomerAuthPage({ initialMode = 'login' }) {
  const { isAuthenticated, user, initializing, sessionExpired } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const mode =
    location.pathname === '/customer/signup'
      ? 'signup'
      : location.pathname === '/customer/login'
        ? 'login'
        : initialMode;

  if (!initializing && isAuthenticated && user) {
    if (user.role === 'CUSTOMER') {
      return <Navigate to="/customer/dashboard" replace />;
    }
    return <Navigate to="/admin" replace />;
  }

  return (
    <AuthPortalShell
      portalLabel="Customer Banking Portal"
      title={mode === 'signup' ? 'Create Customer Account' : 'Customer Sign In'}
      subtitle={
        mode === 'signup'
          ? 'Open your personal BankCore customer profile with instant isolated ledger access.'
          : 'Sign in to inspect your accounts, balances, transfers, and transaction statements.'
      }
      footer={
        <span>
          BankCore Staff or Administrator?{' '}
          <Link to="/admin/login" className="font-semibold text-[#0B1F3A] hover:underline">
            Go to Admin Login
          </Link>
        </span>
      }
    >
      {/* Mode Toggle Tabs */}
      <div
        role="tablist"
        aria-label="Customer Authentication Mode"
        className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          onClick={() => navigate('/customer/login')}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
            mode === 'login'
              ? 'bg-[#0B1F3A] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Customer Login
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          onClick={() => navigate('/customer/signup')}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
            mode === 'signup'
              ? 'bg-[#0B1F3A] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Customer Signup
        </button>
      </div>

      {sessionExpired && mode === 'login' && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <p>Your session expired or was logged out. Sign in again to continue.</p>
        </div>
      )}

      {mode === 'signup' ? (
        <CustomerSignupForm onSwitchToLogin={() => navigate('/customer/login')} />
      ) : (
        <CustomerLoginForm onSwitchToSignup={() => navigate('/customer/signup')} />
      )}
    </AuthPortalShell>
  );
}
