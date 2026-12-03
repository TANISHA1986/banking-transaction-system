import { apiClient } from './client';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
  );
}

export const transactionsApi = {
  async searchTransactions({
    page = 0,
    size = 20,
    sortBy = 'createdAt',
    sortDir = 'desc',
    search,
    type,
    status,
    accountId,
    customerId,
    fromDate,
    toDate,
  } = {}) {
    const { data } = await apiClient.get('/api/transactions', {
      params: cleanParams({
        page,
        size,
        sortBy,
        sortDir,
        search,
        type,
        status,
        accountId,
        customerId,
        fromDate,
        toDate,
      }),
    });
    return data;
  },

  async getTransactionById(transactionId) {
    const { data } = await apiClient.get(`/api/transactions/${encodeURIComponent(transactionId)}`);
    return data;
  },

  async getTransactionDetails(transactionId) {
    const { data } = await apiClient.get(
      `/api/transactions/${encodeURIComponent(transactionId)}/details`
    );
    return data;
  },

  async getTransactionsByAccount(
    accountId,
    { page = 0, size = 20, sortBy = 'createdAt', sortDir = 'desc' } = {}
  ) {
    const { data } = await apiClient.get(`/api/transactions/account/${accountId}`, {
      params: cleanParams({ page, size, sortBy, sortDir }),
    });
    return data;
  },

  async getTransactionsByCustomer(
    customerId,
    { page = 0, size = 20, sortBy = 'createdAt', sortDir = 'desc' } = {}
  ) {
    const { data } = await apiClient.get(`/api/transactions/customer/${customerId}`, {
      params: cleanParams({ page, size, sortBy, sortDir }),
    });
    return data;
  },

  async searchFailedTransactions({
    page = 0,
    size = 20,
    sortDir = 'desc',
    errorCategory,
    search,
    fromDate,
    toDate,
  } = {}) {
    const { data } = await apiClient.get('/api/transactions/failed', {
      params: cleanParams({
        page,
        size,
        sortDir,
        errorCategory,
        search,
        fromDate,
        toDate,
      }),
    });
    return data;
  },

  async deposit(payload) {
    const { data } = await apiClient.post('/api/transactions/deposit', payload);
    return data;
  },

  async withdraw(payload) {
    const { data } = await apiClient.post('/api/transactions/withdraw', payload);
    return data;
  },

  async transfer(payload) {
    const { data } = await apiClient.post('/api/transactions/transfer', payload);
    return data;
  },

  async processBatch(payload) {
    const { data } = await apiClient.post('/api/transactions/batch', payload);
    return data;
  },
};
