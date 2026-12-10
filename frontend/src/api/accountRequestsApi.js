import { apiClient } from './client';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && String(value).trim() !== ''
    )
  );
}

export const accountRequestsApi = {
  async getRequests({ status, page = 0, size = 20 } = {}) {
    const { data } = await apiClient.get('/api/admin/account-requests', {
      params: cleanParams({ status, page, size }),
    });
    return data;
  },

  async approveRequest(id) {
    const { data } = await apiClient.post(`/api/admin/account-requests/${id}/approve`);
    return data;
  },

  async rejectRequest(id, rejectionReason) {
    const { data } = await apiClient.post(`/api/admin/account-requests/${id}/reject`, {
      rejectionReason,
    });
    return data;
  },

  async retryNotification(id) {
    const { data } = await apiClient.post(`/api/admin/account-requests/${id}/retry-notification`);
    return data;
  },
};
