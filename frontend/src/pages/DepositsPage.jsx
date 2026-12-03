import { ArrowDownToLine } from 'lucide-react';
import { PaymentOperationWorkbench } from '../components/transactions/PaymentOperationWorkbench';

export function DepositsPage() {
  return (
    <PaymentOperationWorkbench
      mode="DEPOSIT"
      title="Deposit Funds"
      subtitle="Credit funds into an ACTIVE customer account with idempotent transaction tracking."
      breadcrumbLabel="Deposits"
      icon={ArrowDownToLine}
    />
  );
}
