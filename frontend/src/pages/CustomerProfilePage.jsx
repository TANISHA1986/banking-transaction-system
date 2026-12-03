import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { CheckCircle2, RefreshCw, Save, ShieldCheck, UserCircle2 } from 'lucide-react';
import { customerPortalApi } from '../api/customerPortalApi';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/formatters';

export function CustomerProfilePage() {
  const { user, refreshSession } = useAuth();
  const { addToast } = useToast();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
    },
  });

  const fetchAndPopulate = useCallback(async () => {
    const data = await customerPortalApi.getProfile();
    reset({
      fullName: data?.fullName || '',
      email: data?.email || '',
      phone: data?.phone || '',
    });
    return data;
  }, [reset]);

  useEffect(() => {
    let active = true;
    fetchAndPopulate()
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAndPopulate]);

  const handleReload = async () => {
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    try {
      const data = await fetchAndPopulate();
      setProfile(data);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (values) => {
    setSaveError(null);
    setSavedNotice(false);
    try {
      // Never send customerId from frontend; backend resolves ownership from JWT
      const updated = await customerPortalApi.updateProfile({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        phone: values.phone?.trim() ? values.phone.trim() : null,
      });
      setProfile(updated);
      reset({
        fullName: updated.fullName || '',
        email: updated.email || '',
        phone: updated.phone || '',
      });
      try {
        await refreshSession();
      } catch {
        // Non-fatal: profile update already succeeded in backend database
      }
      setSavedNotice(true);
      addToast({
        type: 'success',
        title: 'Profile Updated',
        message: 'Your BankCore customer profile has been saved.',
      });
    } catch (err) {
      if (err?.validationErrors && typeof err.validationErrors === 'object') {
        Object.entries(err.validationErrors).forEach(([field, msg]) => {
          if (['fullName', 'email', 'phone'].includes(field)) {
            setError(field, { type: 'server', message: msg });
          }
        });
      }
      setSaveError(err);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Customer Profile"
        subtitle="Inspect and update your verified customer contact details."
        breadcrumbs={[
          { label: 'Customer Portal', to: '/customer/dashboard' },
          { label: 'My Profile' },
        ]}
        actions={
          <button
            type="button"
            onClick={handleReload}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Reload
          </button>
        }
      />

      {loading && <LoadingSkeleton variant="cards" count={2} />}

      {!loading && loadError && (
        <ErrorState title="Unable to load your profile" error={loadError} onRetry={handleReload} />
      )}

      {!loading && !loadError && profile && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
            <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0B1F3A] text-[#C59B27]">
                <UserCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Contact Details</h2>
                <p className="text-xs text-slate-500">
                  Changes sync across your customer profile and portal identity
                </p>
              </div>
            </div>

            {saveError && (
              <div className="mb-4">
                <ErrorState title="Could not update profile" error={saveError} />
              </div>
            )}

            {savedNotice && !saveError && (
              <div
                role="status"
                className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                Profile changes saved to PostgreSQL.
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div>
                <label htmlFor="profile-fullName" className="block text-xs font-semibold text-slate-700">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  id="profile-fullName"
                  type="text"
                  {...register('fullName', {
                    required: 'Full name is required',
                    maxLength: { value: 100, message: 'Full name cannot exceed 100 characters' },
                  })}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
                {errors.fullName && (
                  <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="profile-email" className="block text-xs font-semibold text-slate-700">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <input
                  id="profile-email"
                  type="email"
                  {...register('email', {
                    required: 'Email is required',
                    maxLength: { value: 150, message: 'Email cannot exceed 150 characters' },
                    pattern: {
                      value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                      message: 'Enter a valid email address',
                    },
                  })}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
                {errors.email && (
                  <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="profile-phone" className="block text-xs font-semibold text-slate-700">
                  Phone Number <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  placeholder="10 to 15 digits"
                  {...register('phone', {
                    validate: (val) => {
                      const trimmed = (val || '').trim();
                      if (!trimmed) return true;
                      return /^[0-9]{10,15}$/.test(trimmed) || 'Phone must contain 10 to 15 digits';
                    },
                  })}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                />
                {errors.phone && (
                  <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>
                )}
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 text-xs font-semibold text-white hover:bg-[#132B4C] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5 text-[#C59B27]" />
                  {isSubmitting ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
              <ShieldCheck className="h-5 w-5 text-[#A67F18]" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">Identity &amp; Isolation</h2>
                <p className="text-xs text-slate-500">Bound server-side to your JWT claims</p>
              </div>
            </div>

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Customer ID</dt>
                <dd className="font-mono font-semibold text-slate-900">#{profile.id}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Portal Username</dt>
                <dd className="font-mono font-medium text-slate-800">{user?.username || '—'}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Access Role</dt>
                <dd className="font-semibold text-[#0B1F3A]">{user?.role || 'CUSTOMER'}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Registered On</dt>
                <dd className="text-xs text-slate-700 tabular-nums">
                  {formatDateTime(profile.createdAt)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}
