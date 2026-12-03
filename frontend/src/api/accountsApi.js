import { apiClient } from './client';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
  );
}

export const accountsApi = {
  async getAccounts({
    page = 0,
    size = 20,
    sortBy = 'id',
    sortDir = 'asc',
    search,
    status,
    accountType,
  } = {}) {
    const { data } = await apiClient.get('/api/accounts', {
      params: cleanParams({ page, size, sortBy, sortDir, search, status, accountType }),
    });
    return data;
  },

  async getAccountById(id) {
    const { data } = await apiClient.get(`/api/accounts/${id}`);
    return data;
  },

  async getAccountByNumber(accountNumber) {
    const { data } = await apiClient.get(`/api/accounts/number/${encodeURIComponent(accountNumber)}`);
    return data;
  },

  async getAccountsByCustomer(customerId) {
    const { data } = await apiClient.get(`/api/accounts/customer/${customerId}`);
    return data;
  },

  async createAccount(payload) {
    const { data } = await apiClient.post('/api/accounts', payload);
    return data;
  },

  async updateAccountStatus(id, status) {
    const { data } = await apiClient.patch(`/api/accounts/${id}/status`, { status });
    return data;
  },
};
