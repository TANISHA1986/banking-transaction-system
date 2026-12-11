import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MailCheck,
  Send,
  UserPlus,
} from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../api/authApi';
import { AuthPortalShell } from '../components/auth/AuthPortalShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { normalizeEmailAddress, validateEmailAddress } from '../utils/emailValidation';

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

  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpStatusMessage, setOtpStatusMessage] = useState('');
  const [otpError, setOtpError] = useState(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [verificationToken, setVerificationToken] = useState('');

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    setError,
    clearErrors,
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

  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const resetVerificationState = () => {
    setOtpInput('');
    setOtpSent(false);
    setOtpStatusMessage('');
    setOtpError(null);
    setVerifiedEmail('');
    setVerificationToken('');
    setCooldownSeconds(0);
  };

  const handleSendOtp = async () => {
    setOtpError(null);
    setOtpStatusMessage('');
    setSubmitError(null);

    const normalizedEmail = normalizeEmailAddress(getValues('email'));
    const validationResult = validateEmailAddress(normalizedEmail);
    if (validationResult !== true) {
      setError('email', { type: 'validate', message: validationResult });
      return;
    }

    clearErrors('email');
    setValue('email', normalizedEmail, { shouldValidate: true });
    setSendingOtp(true);
    try {
      const res = await authApi.sendSignupEmailOtp({ email: normalizedEmail });
      setOtpSent(true);
      setVerifiedEmail('');
      setVerificationToken('');
      setOtpInput('');
      setCooldownSeconds(Number(res?.resendCooldownSeconds || 60));
      setOtpStatusMessage(
        res?.message || `Verification code sent to ${normalizedEmail}. Enter the 6-digit OTP below.`
      );
      addToast({
        type: 'success',
        title: 'OTP Sent',
        message: res?.message || 'Check your inbox for the 6-digit verification code.',
      });
    } catch (err) {
      if (err?.status === 409) {
        setError('email', { type: 'server', message: err.message });
      }
      setOtpError(err?.message || 'Unable to send email verification code.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    setOtpError(null);
    setSubmitError(null);

    const normalizedEmail = normalizeEmailAddress(getValues('email'));
    const validationResult = validateEmailAddress(normalizedEmail);
    if (validationResult !== true) {
      setError('email', { type: 'validate', message: validationResult });
      return;
    }

    const trimmedOtp = otpInput.trim();
    if (!/^[0-9]{6}$/.test(trimmedOtp)) {
      setOtpError('Enter the 6-digit verification code sent to your email.');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await authApi.verifySignupEmailOtp({
        email: normalizedEmail,
        otp: trimmedOtp,
      });
      setVerifiedEmail(normalizedEmail);
      setVerificationToken(res?.verificationToken || '');
      setOtpStatusMessage(res?.message || 'Email verified successfully.');
      clearErrors('email');
      addToast({
        type: 'success',
        title: 'Email Verified',
        message: 'Email verified successfully. You can now finish creating your account.',
      });
    } catch (err) {
      setOtpError(err?.message || 'Invalid or expired verification code.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const onSubmit = async (values) => {
    setSubmitError(null);
    clearSessionExpired();
    const normalizedEmail = normalizeEmailAddress(values.email);

    if (values.password !== values.confirmPassword) {
      setError('confirmPassword', {
        type: 'validate',
        message: 'Passwords do not match.',
      });
      return;
    }

    if (!verificationToken || verifiedEmail !== normalizedEmail) {
      setError('email', {
        type: 'validate',
        message: 'Email verification required before signup',
      });
      setSubmitError('Please verify your email address with the OTP before creating your account.');
      return;
    }

    try {
      const createdUser = await customerSignup({
        username: values.username.trim(),
        fullName: values.fullName.trim(),
        email: normalizedEmail,
        phone: values.phone.trim(),
        password: values.password,
        confirmPassword: values.confirmPassword,
        verificationToken,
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

  const isEmailVerified = Boolean(verificationToken && verifiedEmail);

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
          <div className="flex items-center justify-between">
            <label htmlFor="cust-signup-email" className="block text-xs font-semibold text-slate-700">
              Email Address
            </label>
            {isEmailVerified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 className="h-3 w-3" />
                Verified
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-col gap-2 sm:flex-row">
            <input
              id="cust-signup-email"
              type="email"
              autoComplete="email"
              readOnly={isEmailVerified}
              placeholder="e.g. aarav@example.com"
              aria-invalid={Boolean(errors.email)}
              {...register('email', {
                validate: validateEmailAddress,
                onChange: (e) => {
                  const nextNormalized = normalizeEmailAddress(e.target.value);
                  if (verifiedEmail && nextNormalized !== verifiedEmail) {
                    resetVerificationState();
                  } else if (otpSent && !verifiedEmail) {
                    setOtpSent(false);
                    setOtpStatusMessage('');
                    setOtpError(null);
                  }
                },
              })}
              className={`h-10 w-full rounded-lg border px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none ${
                isEmailVerified ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-white'
              }`}
            />
            {!isEmailVerified ? (
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={sendingOtp || cooldownSeconds > 0}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#0B1F3A] bg-white px-3 text-xs font-semibold text-[#0B1F3A] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5 text-[#A67F18]" />
                {sendingOtp
                  ? 'Sending...'
                  : cooldownSeconds > 0
                    ? `Resend (${cooldownSeconds}s)`
                    : otpSent
                      ? 'Resend OTP'
                      : 'Send OTP'}
              </button>
            ) : (
              <button
                type="button"
                onClick={resetVerificationState}
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Change
              </button>
            )}
          </div>
          {errors.email && (
            <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
          )}

          {otpStatusMessage && !otpError && (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <MailCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{otpStatusMessage}</span>
            </p>
          )}

          {otpError && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
              {otpError}
            </p>
          )}

          {otpSent && !isEmailVerified && (
            <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <label
                htmlFor="cust-signup-otp"
                className="block text-xs font-semibold text-slate-700"
              >
                Email Verification OTP
              </label>
              <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                <input
                  id="cust-signup-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => {
                    setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (otpError) setOtpError(null);
                  }}
                  placeholder="Enter 6-digit code"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm tracking-widest text-slate-900 placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#0B1F3A]/10 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleVerifyOtp}
                  disabled={verifyingOtp}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#132B4C] disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#C59B27]" />
                  {verifyingOtp ? 'Verifying...' : 'Verify Email'}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Code expires in 10 minutes. Up to 5 verification attempts allowed per OTP.
              </p>
            </div>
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
