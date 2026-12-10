import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Mail,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { accountRequestsApi } from '../../api/accountRequestsApi';
import { useToast } from '../../context/ToastContext';
import { DataTable } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { Modal } from '../ui/Modal';
import { Pagination } from '../ui/Pagination';
import { StatusBadge } from '../ui/StatusBadge';
import { formatCount, formatDateTime, formatINR } from '../../utils/formatters';

const STATUS_FILTERS = [
  { id: 'PENDING', label: 'Pending' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: '', label: 'All Requests' },
];

export function AdminAccountRequestsSection({ onDataChanged }) {
  const { addToast } = useToast();

  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);

  const [pagedData, setPagedData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [bannerMessage, setBannerMessage] = useState(null);

  const [actionId, setActionId] = useState(null);
  const [retryingId, setRetryingId] = useState(null);

  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectValidationError, setRejectValidationError] = useState('');
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await accountRequestsApi.getRequests({
        status: statusFilter,
        page,
        size,
      });
      setPagedData(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page, size]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleApprove = async (req) => {
    setActionId(req.id);
    setBannerMessage(null);
    try {
      const updated = await accountRequestsApi.approveRequest(req.id);
      const emailNotice =
        updated.notificationStatus === 'SENT'
          ? `Confirmation email sent to ${updated.customerEmail}.`
          : `Account is active; email status is ${updated.notificationStatus} (retry available).`;

      setBannerMessage({
        type: 'success',
        text: `Account successfully approved and created. (${updated.createdAccountNumber || ''} — ${emailNotice})`,
      });
      addToast({
        type: 'success',
        title: 'Account Approved',
        message: 'Account successfully approved and created.',
      });
      await loadRequests();
      onDataChanged?.();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Approval Failed',
        message: err.message,
      });
    } finally {
      setActionId(null);
    }
  };

  const openRejectModal = (req) => {
    setRejectTarget(req);
    setRejectionReason('');
    setRejectValidationError('');
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    const trimmed = rejectionReason.trim();
    if (!trimmed) {
      setRejectValidationError('Rejection reason is required.');
      return;
    }
    if (trimmed.length < 3) {
      setRejectValidationError('Rejection reason must be at least 3 characters.');
      return;
    }
    if (trimmed.length > 500) {
      setRejectValidationError('Rejection reason cannot exceed 500 characters.');
      return;
    }

    setRejectSubmitting(true);
    setRejectValidationError('');
    setBannerMessage(null);
    try {
      const updated = await accountRequestsApi.rejectRequest(rejectTarget.id, trimmed);
      setBannerMessage({
        type: 'info',
        text: `Request ${updated.requestId} rejected. Email delivery status: ${updated.notificationStatus}.`,
      });
      addToast({
        type: 'success',
        title: 'Request Rejected',
        message: `Account opening request ${updated.requestId} has been rejected.`,
      });
      setRejectTarget(null);
      setRejectionReason('');
      await loadRequests();
      onDataChanged?.();
    } catch (err) {
      setRejectValidationError(err?.message || 'Unable to reject request.');
    } finally {
      setRejectSubmitting(false);
    }
  };

  const handleRetryEmail = async (req) => {
    setRetryingId(req.id);
    try {
      const updated = await accountRequestsApi.retryNotification(req.id);
      addToast({
        type: updated.notificationStatus === 'SENT' ? 'success' : 'warning',
        title: updated.notificationStatus === 'SENT' ? 'Email Sent' : 'Email Retry Failed',
        message:
          updated.notificationStatus === 'SENT'
            ? `Decision email sent to ${updated.customerEmail}.`
            : updated.notificationError || 'SMTP service unavailable.',
      });
      await loadRequests();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Email Retry Error',
        message: err.message,
      });
    } finally {
      setRetryingId(null);
    }
  };

  const rows = pagedData?.content || [];

  const columns = [
    {
      key: 'requestId',
      header: 'Request ID',
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{r.requestId}</p>
          <p className="text-[11px] text-slate-500">Customer ID #{r.customerId}</p>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-slate-900">{r.customerName}</p>
          <p className="text-[11px] text-slate-500">{r.customerEmail}</p>
        </div>
      ),
    },
    {
      key: 'accountType',
      header: 'Account Type',
      render: (r) => (
        <div>
          <StatusBadge status={r.accountType} />
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Initial: {formatINR(r.initialBalance)}
          </p>
        </div>
      ),
    },
    {
      key: 'requestedAt',
      header: 'Request Date',
      numeric: true,
      render: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.requestedAt)}</span>,
    },
    {
      key: 'status',
      header: 'Request Status',
      render: (r) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={r.status} showDot />
            {r.status !== 'PENDING' && (
              <StatusBadge status={r.notificationStatus} />
            )}
          </div>
          {r.createdAccountNumber && (
            <p className="font-mono text-[11px] font-medium text-emerald-700">
              Acct: {r.createdAccountNumber}
            </p>
          )}
          {r.rejectionReason && (
            <p className="max-w-xs truncate text-[11px] text-red-700" title={r.rejectionReason}>
              Reason: {r.rejectionReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
          {r.status === 'PENDING' && (
            <>
              <button
                type="button"
                disabled={actionId === r.id}
                onClick={() => handleApprove(r)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {actionId === r.id ? 'Approving...' : 'Approve'}
              </button>
              <button
                type="button"
                disabled={actionId === r.id}
                onClick={() => openRejectModal(r)}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </>
          )}
          {r.status !== 'PENDING' && r.notificationStatus === 'FAILED' && (
            <button
              type="button"
              disabled={retryingId === r.id}
              onClick={() => handleRetryEmail(r)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              <Mail className="h-3.5 w-3.5" />
              {retryingId === r.id ? 'Sending...' : 'Retry Email'}
            </button>
          )}
          {r.status !== 'PENDING' && r.notificationStatus !== 'FAILED' && (
            <span className="text-[11px] text-slate-400">
              Reviewed {r.reviewedByUsername ? `by ${r.reviewedByUsername}` : ''}
            </span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Account Opening Requests</h3>
          <p className="text-xs text-slate-500">
            Review customer bank account opening requests, approve to issue an active NG account, or reject with reason.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter.id;
              return (
                <button
                  key={filter.label}
                  type="button"
                  onClick={() => {
                    setStatusFilter(filter.id);
                    setPage(0);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#0B1F3A] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={loadRequests}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {bannerMessage && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            bannerMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-sky-200 bg-sky-50 text-sky-900'
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && <LoadingSkeleton variant="table" count={5} />}

      {!loading && error && (
        <ErrorState
          title="Unable to load Account Opening Requests"
          error={error}
          onRetry={loadRequests}
        />
      )}

      {!loading && !error && (
        <>
          <DataTable
            columns={columns}
            data={rows}
            rowKey="id"
            emptyState={
              <EmptyState
                icon={ClipboardCheck}
                title={
                  statusFilter === 'PENDING'
                    ? 'No pending account opening requests'
                    : 'No account opening requests found'
                }
                description={
                  statusFilter === 'PENDING'
                    ? 'All customer account opening requests have been reviewed.'
                    : 'No requests match the selected status filter.'
                }
              />
            }
          />

          {pagedData && pagedData.totalElements > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                Showing {formatCount(rows.length)} of {formatCount(pagedData.totalElements)} request(s)
              </p>
              <Pagination
                page={pagedData.page}
                totalPages={pagedData.totalPages}
                totalElements={pagedData.totalElements}
                size={pagedData.size}
                onPageChange={setPage}
                onSizeChange={(nextSize) => {
                  setSize(nextSize);
                  setPage(0);
                }}
              />
            </div>
          )}
        </>
      )}

      {/* Reject Request Reason Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => !rejectSubmitting && setRejectTarget(null)}
        title="Reject Account Opening Request"
        subtitle={
          rejectTarget
            ? `${rejectTarget.requestId} — ${rejectTarget.customerName} (${rejectTarget.accountType})`
            : ''
        }
      >
        <form onSubmit={handleRejectSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="admin-reject-reason"
              className="block text-xs font-semibold text-slate-700"
            >
              Rejection Reason <span className="text-red-500">*</span>
            </label>
            <textarea
              id="admin-reject-reason"
              rows={3}
              value={rejectionReason}
              onChange={(e) => {
                setRejectionReason(e.target.value);
                if (rejectValidationError) setRejectValidationError('');
              }}
              placeholder="Provide a clear reason (e.g., KYC identity verification pending or duplicate request)."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1F3A] focus:outline-none"
            />
            {rejectValidationError && (
              <p className="mt-1 text-xs text-red-600">{rejectValidationError}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={rejectSubmitting}
              onClick={() => setRejectTarget(null)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rejectSubmitting}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {rejectSubmitting ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
