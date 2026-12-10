import { apiClient } from './client';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
  );
}

export const reportsApi = {
  async getTopAccounts(limit = 10) {
    const { data } = await apiClient.get('/api/reports/top-accounts', {
      params: cleanParams({ limit }),
    });
    return data;
  },

  async getFailedByReason() {
    const { data } = await apiClient.get('/api/reports/failed-by-reason');
    return data;
  },

  async getFailedByCategory({ fromDate, toDate } = {}) {
    const { data } = await apiClient.get('/api/reports/failed-by-category', {
      params: cleanParams({ fromDate, toDate }),
    });
    return data;
  },

  async getDailyVolume({ fromDate, toDate } = {}) {
    const { data } = await apiClient.get('/api/reports/daily-volume', {
      params: cleanParams({ fromDate, toDate }),
    });
    return data;
  },

  async getHighActivityAccounts(minTxCount = 10) {
    const { data } = await apiClient.get('/api/reports/high-activity-accounts', {
      params: cleanParams({ minTxCount }),
    });
    return data;
  },

  async getCustomerHistory(customerId) {
    const { data } = await apiClient.get(`/api/reports/customer-history/${customerId}`);
    return data;
  },
};
