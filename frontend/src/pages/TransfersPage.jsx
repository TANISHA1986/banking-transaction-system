import { ArrowLeftRight } from 'lucide-react';
import { PaymentOperationWorkbench } from '../components/transactions/PaymentOperationWorkbench';

export function TransfersPage() {
  return (
    <PaymentOperationWorkbench
      mode="TRANSFER"
      title="Fund Transfers"
      subtitle="Atomic account-to-account transfers using ascending lock ordering to prevent deadlocks."
      breadcrumbLabel="Fund Transfers"
      icon={ArrowLeftRight}
    />
  );
}
