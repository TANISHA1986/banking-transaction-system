import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CreditCard,
  Edit3,
  Plus,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import { customersApi } from '../api/customersApi';
import { accountsApi } from '../api/accountsApi';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchInput } from '../components/ui/SearchInput';
import { FilterDropdown } from '../components/ui/FilterDropdown';
import { DataTable } from '../components/ui/DataTable';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { StatusBadge } from '../components/ui/StatusBadge';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { CustomerFormModal } from '../components/customers/CustomerFormModal';
import { formatCount, formatDateTime, formatINR } from '../utils/formatters';

export function CustomersPage() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('asc');

  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerAccounts, setCustomerAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await customersApi.getCustomersPaged({
        page,
        size,
        sortBy,
        sortDir,
        search: debouncedSearch,
      });
      setPagedData(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, size, sortBy, sortDir, debouncedSearch]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openCustomerDrawer = async (customer) => {
    setSelectedCustomer(customer);
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const accts = await accountsApi.getAccountsByCustomer(customer.id);
      setCustomerAccounts(accts || []);
    } catch (err) {
      setAccountsError(err);
    } finally {
      setAccountsLoading(false);
    }
  };

  const columns = [
    {
      key: 'id',
      header: 'Customer ID',
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#0B1F3A]">#{row.id}</span>
      ),
    },
    {
      key: 'fullName',
      header: 'Full Name',
      render: (row) => <span className="font-medium text-slate-900">{row.fullName}</span>,
    },
    {
      key: 'email',
      header: 'Email',
      render: (row) => <span className="text-slate-600">{row.email}</span>,
    },
    {
      key: 'phone',
      header: 'Phone',
      numeric: true,
      render: (row) => <span className="text-slate-600">{row.phone || '—'}</span>,
    },
    {
      key: 'createdAt',
      header: 'Registered',
      numeric: true,
      render: (row) => (
        <span className="text-xs text-slate-500">{formatDateTime(row.createdAt)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(row);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => openCustomerDrawer(row)}
            className="inline-flex items-center gap-1 rounded-md bg-[#0B1F3A]/8 px-2.5 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#0B1F3A]/15"
          >
            Accounts
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Management"
        subtitle="Onboard banking customers, update contact profiles, and inspect linked accounts."
        breadcrumbs={[{ label: 'BankCore', to: '/' }, { label: 'Customer Management' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadCustomers}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 text-xs font-medium text-white shadow-xs hover:bg-[#132B4C]"
            >
              <UserPlus className="h-3.5 w-3.5 text-[#C59B27]" />
              New Customer
            </button>
          </div>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-end sm:justify-between">
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search by customer ID, name, or email..."
          className="w-full sm:max-w-sm"
        />

        <div className="flex flex-wrap items-end gap-2.5">
          <FilterDropdown
            label="Sort Field"
            value={sortBy}
            onChange={(val) => {
              setSortBy(val || 'id');
              setPage(0);
            }}
            allLabel="ID (Default)"
            options={[
              { value: 'fullName', label: 'Full Name' },
              { value: 'email', label: 'Email' },
              { value: 'createdAt', label: 'Created Date' },
            ]}
          />
          <FilterDropdown
            label="Order"
            value={sortDir}
            onChange={(val) => {
              setSortDir(val || 'asc');
              setPage(0);
            }}
            allLabel="Ascending"
            options={[{ value: 'desc', label: 'Descending' }]}
          />
        </div>
      </div>

      {loading && <LoadingSkeleton variant="table" count={6} />}

      {!loading && error && (
        <ErrorState
          title="Unable to load customers"
          error={error}
          onRetry={loadCustomers}
        />
      )}

      {!loading && !error && pagedData && (
        <>
          <DataTable
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            onRowClick={openCustomerDrawer}
            emptyState={
              <EmptyState
                icon={Users}
                title="No matching customers"
                description={
                  debouncedSearch
                    ? `No customers matched "${debouncedSearch}".`
                    : 'Register your first customer to begin opening banking accounts.'
                }
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomer(null);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#132B4C]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Register Customer
                  </button>
                }
              />
            }
          />
          <Pagination
            page={pagedData.page}
            size={pagedData.size}
            totalElements={pagedData.totalElements}
            totalPages={pagedData.totalPages}
            first={pagedData.first}
            last={pagedData.last}
            onPageChange={setPage}
            onSizeChange={(newSize) => {
              setSize(newSize);
              setPage(0);
            }}
          />
        </>
      )}

      <CustomerFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialCustomer={editingCustomer}
        onSaved={loadCustomers}
      />

      <Drawer
        open={Boolean(selectedCustomer)}
        onClose={() => setSelectedCustomer(null)}
        title={selectedCustomer?.fullName || 'Customer Profile'}
        subtitle={
          selectedCustomer
            ? `Customer ID #${selectedCustomer.id} · ${selectedCustomer.email}`
            : ''
        }
      >
        {selectedCustomer && (
          <div className="space-y-6">
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/60 text-xs">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-slate-500">Customer ID</dt>
                <dd className="font-mono font-semibold text-slate-900">#{selectedCustomer.id}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-slate-500">Email</dt>
                <dd className="font-medium text-slate-800">{selectedCustomer.email}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-slate-500">Phone</dt>
                <dd className="font-medium text-slate-800 tabular-nums">
                  {selectedCustomer.phone || '—'}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-slate-500">Registered At</dt>
                <dd className="text-slate-700 tabular-nums">
                  {formatDateTime(selectedCustomer.createdAt)}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Linked Accounts ({formatCount(customerAccounts.length)})
              </h3>
              <Link
                to={`/transaction-history?customerId=${selectedCustomer.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:text-[#A67F18]"
              >
                Full Transaction History
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {accountsLoading && <LoadingSkeleton variant="table" count={3} />}
            {!accountsLoading && accountsError && (
              <ErrorState title="Could not load linked accounts" error={accountsError} />
            )}
            {!accountsLoading && !accountsError && customerAccounts.length === 0 && (
              <EmptyState
                icon={CreditCard}
                title="No accounts opened yet"
                description="Open a savings or current account for this customer from Account Management."
              />
            )}
            {!accountsLoading && !accountsError && customerAccounts.length > 0 && (
              <div className="space-y-2.5">
                {customerAccounts.map((acct) => (
                  <div
                    key={acct.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-semibold text-[#0B1F3A]">
                          {acct.accountNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">Account ID #{acct.id}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={acct.accountType} />
                        <StatusBadge status={acct.status} showDot />
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                      <span className="text-xs text-slate-500">Current Balance</span>
                      <span className="text-base font-semibold text-slate-900 tabular-nums">
                        {formatINR(acct.balance)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
