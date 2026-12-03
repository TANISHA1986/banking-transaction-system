import { Modal } from '../ui/Modal';
import { CustomerForm } from './CustomerForm';

export function CustomerFormModal({ open, onClose, initialCustomer = null, onSaved }) {
  const isEdit = Boolean(initialCustomer);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Customer #${initialCustomer?.id}` : 'Register New Customer'}
      subtitle="Validated directly against Spring Boot customer constraints."
    >
      <CustomerForm
        initialCustomer={initialCustomer}
        onCancel={onClose}
        onSuccess={async (saved) => {
          await onSaved?.(saved);
          onClose();
        }}
      />
    </Modal>
  );
}
