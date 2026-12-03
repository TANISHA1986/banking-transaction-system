import { apiClient } from './client';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
  );
}

export const customersApi = {
  async getAllCustomers() {
    const { data } = await apiClient.get('/api/customers');
    return data;
  },

  async getCustomersPaged({ page = 0, size = 20, sortBy = 'id', sortDir = 'asc', search } = {}) {
    const { data } = await apiClient.get('/api/customers/paged', {
      params: cleanParams({ page, size, sortBy, sortDir, search }),
    });
    return data;
  },

  async getCustomerById(id) {
    const { data } = await apiClient.get(`/api/customers/${id}`);
    return data;
  },

  async createCustomer(payload) {
    const { data } = await apiClient.post('/api/customers', payload);
    return data;
  },

  async updateCustomer(id, payload) {
    const { data } = await apiClient.put(`/api/customers/${id}`, payload);
    return data;
  },
};
