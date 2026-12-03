import { useCallback, useEffect, useState } from 'react';
import { Edit3, RefreshCw, UserPlus, Users } from 'lucide-react';
import { customersApi } from '../../api/customersApi';
import { accountsApi } from '../../api/accountsApi';
import { transactionsApi } from '../../api/transactionsApi';
import { SearchInput } from '../ui/SearchInput';
import { DataTable } from '../ui/DataTable';
import { Pagination } from '../ui/Pagination';
import { Drawer } from '../ui/Drawer';
import { StatusBadge } from '../ui/StatusBadge';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { CustomerFormModal } from '../customers/CustomerFormModal';
import { formatDateTime, formatINR } from '../../utils/formatters';

export function AdminCustomersSection({ onDataChanged }) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);

  const [inspected, setInspected] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [history, setHistory] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);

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
        size: 10,
        sortBy: 'id',
        sortDir: 'asc',
        search: debouncedSearch,
      });
      setPagedData(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const inspectCustomer = async (customer) => {
    setInspected(customer);
    setDetailLoading(true);
    try {
      const [acctList, txPage] = await Promise.all([
        accountsApi.getAccountsByCustomer(customer.id),
        transactionsApi.getTransactionsByCustomer(customer.id, { page: 0, size: 10 }),
      ]);
      setAccounts(acctList || []);
      setHistory(txPage?.content || []);
    } catch {
      setAccounts([]);
      setHistory([]);
    } finally {
      setDetailLoading(false);
    }
  };

  const columns = [
    {
      key: 'id',
      header: 'ID',
      numeric: true,
      render: (r) => <span className="font-mono text-xs font-semibold text-[#0B1F3A]">#{r.id}</span>,
    },
    { key: 'fullName', header: 'Full Name', render: (r) => <span className="font-medium">{r.fullName}</span> },
    { key: 'email', header: 'Email' },
    { key: 'phone', header: 'Phone', numeric: true, render: (r) => r.phone || '—' },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(r);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => inspectCustomer(r)}
            className="rounded bg-[#0B1F3A]/8 px-2.5 py-1 text-xs font-medium text-[#0B1F3A] hover:bg-[#0B1F3A]/15"
          >
            Inspect
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Filter customers by ID, name, or email..."
          className="w-full sm:max-w-sm"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadCustomers}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 text-xs font-medium text-white hover:bg-[#132B4C]"
          >
            <UserPlus className="h-3.5 w-3.5 text-[#C59B27]" />
            Add Customer
          </button>
        </div>
      </div>

      {loading && <LoadingSkeleton variant="table" count={5} />}
      {!loading && error && <ErrorState title="Failed to load customers" error={error} onRetry={loadCustomers} />}
      {!loading && !error && pagedData && (
        <>
          <DataTable
            compact
            columns={columns}
            data={pagedData.content || []}
            rowKey="id"
            onRowClick={inspectCustomer}
            emptyState={<EmptyState icon={Users} title="No customers found" description="No customer records match your query." />}
          />
          <Pagination
            page={pagedData.page}
            size={pagedData.size}
            totalElements={pagedData.totalElements}
            totalPages={pagedData.totalPages}
            first={pagedData.first}
            last={pagedData.last}
            onPageChange={setPage}
          />
        </>
      )}

      <CustomerFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialCustomer={editingCustomer}
        onSaved={async () => {
          await loadCustomers();
          onDataChanged?.();
        }}
      />

      <Drawer
        open={Boolean(inspected)}
        onClose={() => setInspected(null)}
        title={inspected?.fullName || 'Customer Administration'}
        subtitle={inspected ? `ID #${inspected.id} · ${inspected.email}` : ''}
      >
        {inspected && (
          <div className="space-y-5">
            {detailLoading ? (
              <LoadingSkeleton variant="table" count={4} />
            ) : (
              <>
                <div>
                  <h4 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                    Customer Accounts ({accounts.length})
                  </h4>
                  {accounts.length === 0 ? (
                    <EmptyState title="No accounts" description="This customer has no bank accounts yet." />
                  ) : (
                    <div className="space-y-2">
                      {accounts.map((a) => (
                        <div key={a.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs">
                          <div>
                            <p className="font-mono font-semibold text-[#0B1F3A]">{a.accountNumber}</p>
                            <StatusBadge status={a.accountType} />
                          </div>
                          <div className="text-right">
                            <p className="font-semibold text-slate-900 tabular-nums">{formatINR(a.balance)}</p>
                            <StatusBadge status={a.status} showDot />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                    Recent Customer Transactions ({history.length})
                  </h4>
                  {history.length === 0 ? (
                    <EmptyState title="No transactions" description="No transactions recorded for this customer." />
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                      {history.map((tx) => (
                        <div key={tx.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                          <div>
                            <p className="font-mono font-semibold text-slate-800">{tx.transactionId}</p>
                            <p className="text-[11px] text-slate-500">{formatDateTime(tx.createdAt)}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold text-slate-900 tabular-nums">{formatINR(tx.amount)}</p>
                            <StatusBadge status={tx.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
