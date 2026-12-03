import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { CheckCircle2, UserCheck, UserPlus } from 'lucide-react';
import { accountsApi } from '../../api/accountsApi';
import { customersApi } from '../../api/customersApi';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../ui/Modal';
import { SearchInput } from '../ui/SearchInput';
import { CustomerForm } from '../customers/CustomerForm';
import { formatDateTime } from '../../utils/formatters';

export function OpenAccountModal({ open, onClose, onCreated, initialCustomerId = '' }) {
  const { addToast } = useToast();

  const [customerMode, setCustomerMode] = useState('existing');
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [newlyCreatedBanner, setNewlyCreatedBanner] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      customerId: initialCustomerId ? String(initialCustomerId) : '',
      accountType: 'SAVINGS',
      initialBalance: '0.00',
    },
  });

  const refreshCustomers = useCallback(async () => {
    setLoadingCustomers(true);
    setLoadError(null);
    try {
      const list = await customersApi.getAllCustomers();
      setCustomers(list || []);
      return list || [];
    } catch (err) {
      setLoadError(err);
      return [];
    } finally {
      setLoadingCustomers(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setCustomerMode('existing');
    setCustomerSearch('');
    setSubmitError(null);
    setNewlyCreatedBanner(null);
    reset({
      customerId: initialCustomerId ? String(initialCustomerId) : '',
      accountType: 'SAVINGS',
      initialBalance: '0.00',
    });
    refreshCustomers();
  }, [open, initialCustomerId, reset, refreshCustomers]);

  const watchCustomerId = watch('customerId');

  const filteredCustomers = useMemo(() => {
    const term = customerSearch.trim().toLowerCase();
    if (!term) return customers;
    return customers.filter(
      (c) =>
        String(c.id).includes(term) ||
        c.fullName?.toLowerCase().includes(term) ||
        c.email?.toLowerCase().includes(term) ||
        c.phone?.toLowerCase().includes(term)
    );
  }, [customers, customerSearch]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(watchCustomerId)) || null,
    [customers, watchCustomerId]
  );

  const handleCustomerCreated = async (savedCustomer) => {
    const updatedList = await refreshCustomers();
    const existsInList = updatedList.some((c) => c.id === savedCustomer.id);
    if (!existsInList) {
      setCustomers((prev) => [savedCustomer, ...prev]);
    }
    setCustomerSearch('');
    setValue('customerId', String(savedCustomer.id), { shouldValidate: true });
    setCustomerMode('existing');
    setNewlyCreatedBanner(savedCustomer);
    setSubmitError(null);
  };

  const onSubmitAccount = async (values) => {
    setSubmitError(null);
    const payload = {
      customerId: Number(values.customerId),
      accountType: values.accountType,
      initialBalance: values.initialBalance === '' ? 0 : Number(values.initialBalance),
    };

    try {
      const created = await accountsApi.createAccount(payload);
      addToast({
        type: 'success',
        title: 'Account Opened',
        message: `${created.accountNumber} (${created.accountType}) created for ${created.customerName}.`,
      });
      await onCreated?.(created);
      onClose();
    } catch (err) {
      setSubmitError(err);
    }
  };

  return (
    <Modal
      open={open}
      onClose={isSubmitting ? undefined : onClose}
      title="Open New Bank Account"
      subtitle="Select an existing customer or register a new customer inline before opening the account."
      maxWidth="max-w-xl"
    >
      <div className="space-y-5">
        {/* Customer Mode Selector: Option A vs Option B */}
        <div>
          <span className="mb-2 block text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Step 1 — Customer Selection
          </span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setCustomerMode('existing')}
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-all ${
                customerMode === 'existing'
                  ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserCheck
                className={`h-4 w-4 shrink-0 ${
                  customerMode === 'existing' ? 'text-[#C59B27]' : 'text-slate-400'
                }`}
              />
              <div>
                <p className="font-semibold">Option A: Existing Customer</p>
                <p
                  className={`text-[11px] ${
                    customerMode === 'existing' ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  Search &amp; select customer
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setCustomerMode('new');
                setNewlyCreatedBanner(null);
              }}
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-all ${
                customerMode === 'new'
                  ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserPlus
                className={`h-4 w-4 shrink-0 ${
                  customerMode === 'new' ? 'text-[#C59B27]' : 'text-slate-400'
                }`}
              />
              <div>
                <p className="font-semibold">Option B: Add New Customer</p>
                <p
                  className={`text-[11px] ${
                    customerMode === 'new' ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  Create &amp; auto-select customer
                </p>
              </div>
            </button>
          </div>
        </div>

        {customerMode === 'new' ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-slate-900">Create New Customer</h3>
              <p className="text-xs text-slate-500">
                Uses existing customer registration API; automatically selects the created customer for account opening.
              </p>
            </div>
            <CustomerForm
              submitLabel="Create Customer & Select"
              onCancel={() => setCustomerMode('existing')}
              onSuccess={handleCustomerCreated}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmitAccount)} className="space-y-4" noValidate>
            {loadError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                Unable to load customers: {loadError.message}
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {submitError.message}
              </div>
            )}

            {newlyCreatedBanner && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Customer <strong>{newlyCreatedBanner.fullName}</strong> (#{newlyCreatedBanner.id}) created and selected below.
                </span>
              </div>
            )}

            <div className="space-y-2.5">
              <SearchInput
                value={customerSearch}
                onChange={setCustomerSearch}
                placeholder="Search customer by ID, name, email, or phone..."
                ariaLabel="Search existing customers"
              />

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Account Holder <span className="text-red-500">*</span>
                </label>
                <select
                  disabled={loadingCustomers}
                  {...register('customerId', { required: 'Please select a customer' })}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none disabled:bg-slate-50"
                >
                  <option value="">
                    {loadingCustomers
                      ? 'Loading customers...'
                      : filteredCustomers.length === 0
                        ? 'No matching customers found'
                        : `Select customer (${filteredCustomers.length} shown)...`}
                  </option>
                  {filteredCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.id} — {c.fullName} ({c.email})
                    </option>
                  ))}
                </select>
                {errors.customerId && (
                  <p className="mt-1 text-xs text-red-600">{errors.customerId.message}</p>
                )}
              </div>

              {selectedCustomer && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                    <span className="font-semibold text-slate-900">Selected Customer Details</span>
                    <span className="font-mono font-semibold text-[#0B1F3A]">
                      ID #{selectedCustomer.id}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <p className="text-slate-600">
                      Name: <strong className="text-slate-900">{selectedCustomer.fullName}</strong>
                    </p>
                    <p className="text-slate-600">
                      Email: <strong className="text-slate-900">{selectedCustomer.email}</strong>
                    </p>
                    <p className="text-slate-600 tabular-nums">
                      Phone: <strong className="text-slate-900">{selectedCustomer.phone || '—'}</strong>
                    </p>
                    <p className="text-slate-600 tabular-nums">
                      Registered:{' '}
                      <strong className="text-slate-900">
                        {formatDateTime(selectedCustomer.createdAt)}
                      </strong>
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4">
              <span className="mb-3 block text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Step 2 — Account Configuration
              </span>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Account Type <span className="text-red-500">*</span>
                  </label>
                  <select
                    {...register('accountType', { required: 'Account type is required' })}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0B1F3A] focus:outline-none"
                  >
                    <option value="SAVINGS">SAVINGS</option>
                    <option value="CURRENT">CURRENT</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Initial Balance (INR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    {...register('initialBalance', {
                      validate: (val) => {
                        if (val === '' || val === null) return true;
                        const num = Number(val);
                        if (Number.isNaN(num) || num < 0) {
                          return 'Initial balance cannot be negative';
                        }
                        return true;
                      },
                    })}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900 tabular-nums focus:border-[#0B1F3A] focus:outline-none"
                  />
                  {errors.initialBalance && (
                    <p className="mt-1 text-xs text-red-600">{errors.initialBalance.message}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || loadingCustomers}
                className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#132B4C] disabled:opacity-60"
              >
                {isSubmitting ? 'Opening...' : 'Open Account'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
