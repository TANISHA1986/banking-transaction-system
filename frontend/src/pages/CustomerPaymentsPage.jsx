import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { customerPortalApi } from '../api/customerPortalApi';
import { PaymentOperationWorkbench } from '../components/transactions/PaymentOperationWorkbench';
import { PageHeader } from '../components/ui/PageHeader';

const PAYMENT_MODES = [
  {
    mode: 'DEPOSIT',
    label: 'Deposit',
    title: 'Deposit to My Account',
    subtitle: 'Credit funds directly into one of your active BankCore accounts.',
    icon: ArrowDownToLine,
  },
  {
    mode: 'WITHDRAWAL',
    label: 'Withdraw',
    title: 'Withdraw from My Account',
    subtitle: 'Debit an owned active account with real-time negative-balance protection.',
    icon: ArrowUpFromLine,
  },
  {
    mode: 'TRANSFER',
    label: 'Transfer',
    title: 'Transfer Funds',
    subtitle: 'Send money atomically from one of your accounts to any active BankCore account.',
    icon: ArrowLeftRight,
  },
];

function resolveInitialMode(rawMode) {
  const upper = String(rawMode || '').toUpperCase();
  if (PAYMENT_MODES.some((m) => m.mode === upper)) {
    return upper;
  }
  return 'DEPOSIT';
}

export function CustomerPaymentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeMode = resolveInitialMode(searchParams.get('mode'));
  const currentCfg = PAYMENT_MODES.find((m) => m.mode === activeMode) || PAYMENT_MODES[0];

  const handleSelectMode = (mode) => {
    setSearchParams({ mode }, { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Transfers"
        subtitle="Self-service deposits, withdrawals, and atomic fund transfers strictly scoped to your accounts."
        breadcrumbs={[
          { label: 'Customer Portal', to: '/customer/dashboard' },
          { label: 'Payments & Transfers' },
        ]}
      />

      <div
        role="tablist"
        aria-label="Customer Payment Operation"
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
      >
        {PAYMENT_MODES.map((item) => {
          const Icon = item.icon;
          const active = activeMode === item.mode;
          return (
            <button
              key={item.mode}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectMode(item.mode)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#C59B27]' : 'text-slate-400'}`} />
              {item.label}
            </button>
          );
        })}
      </div>

      <PaymentOperationWorkbench
        key={activeMode}
        embedded
        mode={currentCfg.mode}
        title={currentCfg.title}
        subtitle={currentCfg.subtitle}
        breadcrumbLabel={currentCfg.label}
        icon={currentCfg.icon}
        homeBreadcrumb={{ label: 'Customer Portal', to: '/customer/dashboard' }}
        fetchAccounts={customerPortalApi.getAccounts}
        submitDeposit={customerPortalApi.deposit}
        submitWithdraw={customerPortalApi.withdraw}
        submitTransfer={customerPortalApi.transfer}
        allowExternalTransferDestination
      />
    </div>
  );
}
