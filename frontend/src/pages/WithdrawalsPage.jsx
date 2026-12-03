import { ArrowUpFromLine } from 'lucide-react';
import { PaymentOperationWorkbench } from '../components/transactions/PaymentOperationWorkbench';

export function WithdrawalsPage() {
  return (
    <PaymentOperationWorkbench
      mode="WITHDRAWAL"
      title="Withdraw Funds"
      subtitle="Debit funds using PostgreSQL pessimistic write locking and balance validation."
      breadcrumbLabel="Withdrawals"
      icon={ArrowUpFromLine}
    />
  );
}
