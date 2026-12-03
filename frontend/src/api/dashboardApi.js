import { apiClient } from './client';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
  );
}

export const dashboardApi = {
  async getSummary({ fromDate, toDate } = {}) {
    const { data } = await apiClient.get('/api/dashboard/summary', {
      params: cleanParams({ fromDate, toDate }),
    });
    return data;
  },
};
