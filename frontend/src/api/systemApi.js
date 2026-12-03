import { apiClient } from './client';

export const systemApi = {
  async getHealth() {
    const { data } = await apiClient.get('/api/v1/health');
    return data;
  },

  async getMetrics() {
    const { data } = await apiClient.get('/api/system/metrics');
    return data;
  },
};
