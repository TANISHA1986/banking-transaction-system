import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { customersApi } from '../../api/customersApi';
import { useToast } from '../../context/ToastContext';

export function CustomerForm({
  initialCustomer = null,
  onSuccess,
  onCancel,
  submitLabel,
}) {
  const { addToast } = useToast();
  const isEdit = Boolean(initialCustomer);
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
    },
  });

  useEffect(() => {
    setServerError(null);
    reset({
      fullName: initialCustomer?.fullName || '',
      email: initialCustomer?.email || '',
      phone: initialCustomer?.phone || '',
    });
  }, [initialCustomer, reset]);

  const onSubmit = async (values) => {
    setServerError(null);
    const payload = {
      fullName: values.fullName.trim(),
      email: values.email.trim(),
      phone: values.phone?.trim() ? values.phone.trim() : null,
    };

    try {
      const saved = isEdit
        ? await customersApi.updateCustomer(initialCustomer.id, payload)
        : await customersApi.createCustomer(payload);
      addToast({
        type: 'success',
        title: isEdit ? 'Customer Updated' : 'Customer Registered',
        message: `${saved.fullName} (ID #${saved.id}) saved successfully.`,
      });
      await onSuccess?.(saved);
    } catch (err) {
      setServerError(err);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <p className="font-semibold">{serverError.message}</p>
          {serverError.validationErrors && (
            <ul className="mt-1 list-disc pl-4">
              {Object.entries(serverError.validationErrors).map(([field, msg]) => (
                <li key={field}>
                  {field}: {msg}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700">
          Full Name <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          {...register('fullName', {
            required: 'Full name is required',
            validate: (val) =>
              val?.trim().length > 0 ? true : 'Full name is required',
            maxLength: { value: 100, message: 'Cannot exceed 100 characters' },
          })}
          placeholder="e.g. Aarav Sharma"
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
        />
        {errors.fullName && (
          <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>
        )}
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700">
          Email Address <span className="text-red-500">*</span>
        </label>
        <input
          type="email"
          {...register('email', {
            required: 'Email address is required',
            maxLength: { value: 150, message: 'Cannot exceed 150 characters' },
            pattern: {
              value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
              message: 'Enter a valid email address',
            },
          })}
          placeholder="name@company.com"
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
        />
        {errors.email && (
          <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
        )}
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700">
          Phone Number (10–15 digits)
        </label>
        <input
          type="tel"
          {...register('phone', {
            validate: (val) =>
              !val || !val.trim() || /^[0-9]{10,15}$/.test(val.trim())
                ? true
                : 'Phone must contain 10 to 15 numeric digits',
          })}
          placeholder="9876543210"
          className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-[#0B1F3A] focus:outline-none"
        />
        {errors.phone && (
          <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
        {onCancel && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#132B4C] disabled:opacity-60"
        >
          {isSubmitting
            ? 'Saving...'
            : submitLabel || (isEdit ? 'Save Changes' : 'Register Customer')}
        </button>
      </div>
    </form>
  );
}
