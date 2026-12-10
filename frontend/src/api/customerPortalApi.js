import { apiClient } from './client';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && String(value).trim() !== ''
    )
  );
}

export const customerPortalApi = {
  async getProfile() {
    const { data } = await apiClient.get('/api/customer/profile');
    return data;
  },

  async updateProfile(payload) {
    const { data } = await apiClient.put('/api/customer/profile', payload);
    return data;
  },

  async getAccounts() {
    const { data } = await apiClient.get('/api/customer/accounts');
    return data;
  },

  async getAccountById(accountId) {
    const { data } = await apiClient.get(`/api/customer/accounts/${accountId}`);
    return data;
  },

  async openAccount(payload) {
    const { data } = await apiClient.post('/api/customer/accounts', payload);
    return data;
  },

  async getAccountRequests() {
    const { data } = await apiClient.get('/api/customer/account-requests');
    return data;
  },

  async submitAccountRequest(payload) {
    const { data } = await apiClient.post('/api/customer/account-requests', payload);
    return data;
  },

  async getAccountRequestById(requestId) {
    const { data } = await apiClient.get(
      `/api/customer/account-requests/${encodeURIComponent(requestId)}`
    );
    return data;
  },

  async getTransactions({
    page = 0,
    size = 20,
    sortBy = 'createdAt',
    sortDir = 'desc',
    search,
    type,
    status,
    accountId,
    fromDate,
    toDate,
  } = {}) {
    const { data } = await apiClient.get('/api/customer/transactions', {
      params: cleanParams({
        page,
        size,
        sortBy,
        sortDir,
        search,
        type,
        status,
        accountId,
        fromDate,
        toDate,
      }),
    });
    return data;
  },

  async getTransactionDetails(transactionId) {
    const { data } = await apiClient.get(
      `/api/customer/transactions/${encodeURIComponent(transactionId)}`
    );
    return data;
  },

  async deposit(payload) {
    const { data } = await apiClient.post('/api/customer/transactions/deposit', payload);
    return data;
  },

  async withdraw(payload) {
    const { data } = await apiClient.post('/api/customer/transactions/withdraw', payload);
    return data;
  },

  async transfer(payload) {
    const { data } = await apiClient.post('/api/customer/transactions/transfer', payload);
    return data;
  },
};
